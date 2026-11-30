BEGIN;
SET LOCAL lock_timeout = '2s';

-- The homolog pilot is already versioned. Provision empty, private production storage
-- from its table shapes, preserving checks and indexes without copying rows or ACLs.
CREATE SCHEMA analytics_history_private;
REVOKE ALL ON SCHEMA analytics_history_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE analytics_history_private.analytics_history_jobs
  (LIKE homolog.analytics_history_jobs INCLUDING ALL);
CREATE TABLE analytics_history_private.analytics_prospective_positions
  (LIKE homolog.analytics_prospective_positions INCLUDING ALL);
CREATE TABLE analytics_history_private.analytics_prospective_events
  (LIKE homolog.analytics_prospective_events INCLUDING ALL);
CREATE TABLE analytics_history_private.analytics_prospective_forecasts
  (LIKE homolog.analytics_prospective_forecasts INCLUDING ALL);

-- LIKE does not copy foreign keys. All links must remain within the production history.
ALTER TABLE analytics_history_private.analytics_prospective_positions
  ADD FOREIGN KEY (revision) REFERENCES analytics_history_private.analytics_history_jobs (revision);
ALTER TABLE analytics_history_private.analytics_prospective_events
  ADD FOREIGN KEY (revision) REFERENCES analytics_history_private.analytics_history_jobs (revision),
  ADD FOREIGN KEY (previous_event_id) REFERENCES analytics_history_private.analytics_prospective_events (id);
ALTER TABLE analytics_history_private.analytics_prospective_forecasts
  ADD FOREIGN KEY (revision) REFERENCES analytics_history_private.analytics_history_jobs (revision);

ALTER TABLE analytics_history_private.analytics_history_jobs
  DROP CONSTRAINT analytics_history_jobs_reason_check,
  ADD CONSTRAINT analytics_history_jobs_reason_check
    CHECK (reason IN ('partial', 'error', 'cancelled', 'incomplete', 'superseded', 'retry_exhausted', 'capture_paused'));

ALTER TABLE analytics_history_private.analytics_history_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_history_private.analytics_prospective_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_history_private.analytics_prospective_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_history_private.analytics_prospective_forecasts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA analytics_history_private FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA analytics_history_private FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION analytics_history_private.reject_evidence_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, pg_temp
AS $function$
BEGIN
  RAISE EXCEPTION 'Analytics evidence is immutable' USING ERRCODE = '55000';
END;
$function$;
REVOKE ALL ON FUNCTION analytics_history_private.reject_evidence_mutation() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER analytics_positions_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON analytics_history_private.analytics_prospective_positions
  FOR EACH STATEMENT EXECUTE FUNCTION analytics_history_private.reject_evidence_mutation();
CREATE TRIGGER analytics_events_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON analytics_history_private.analytics_prospective_events
  FOR EACH STATEMENT EXECUTE FUNCTION analytics_history_private.reject_evidence_mutation();
CREATE TRIGGER analytics_forecasts_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON analytics_history_private.analytics_prospective_forecasts
  FOR EACH STATEMENT EXECUTE FUNCTION analytics_history_private.reject_evidence_mutation();

-- Trigger state is the database-side activation gate. RPCs check the flag while
-- holding a SHARE lock, so disabling the trigger also fences in-flight workers.
CREATE FUNCTION analytics_history_private.capture_active() RETURNS boolean
LANGUAGE sql STABLE SET search_path TO pg_catalog, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.policy_sync_runs'::regclass
      AND tgname = 'analytics_enqueue_history_after_run'
      AND tgenabled = 'O'
  );
$function$;
REVOKE ALL ON FUNCTION analytics_history_private.capture_active() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION analytics_history_private.analytics_enqueue_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog, pg_temp
AS $function$
DECLARE
  new_outcome text;
  old_outcome text;
BEGIN
  new_outcome := CASE
    WHEN NEW.status IN ('partial', 'error', 'cancelled') THEN NEW.status
    WHEN NEW.status = 'success' AND NEW.emissoes_status = 'success' AND NEW.cobrancas_status = 'success'
      THEN 'success'
    WHEN NEW.status = 'success' THEN 'incomplete'
  END;
  IF new_outcome IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'UPDATE' THEN
    old_outcome := CASE
      WHEN OLD.status IN ('partial', 'error', 'cancelled') THEN OLD.status
      WHEN OLD.status = 'success' AND OLD.emissoes_status = 'success' AND OLD.cobrancas_status = 'success'
        THEN 'success'
      WHEN OLD.status = 'success' THEN 'incomplete'
    END;
    IF new_outcome IS NOT DISTINCT FROM old_outcome THEN RETURN NEW; END IF;
  END IF;

  INSERT INTO analytics_history_private.analytics_history_jobs (run_id, terminal_at, status, reason)
    VALUES (NEW.id, clock_timestamp(),
      CASE WHEN new_outcome = 'success' THEN 'pending' ELSE 'gap' END,
      nullif(new_outcome, 'success'));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Analytics history enqueue failed (SQLSTATE %)', SQLSTATE;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION analytics_history_private.analytics_enqueue_history() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER analytics_enqueue_history_after_run
  AFTER INSERT OR UPDATE OF status, emissoes_status, cobrancas_status ON public.policy_sync_runs
  FOR EACH ROW EXECUTE FUNCTION analytics_history_private.analytics_enqueue_history();

ALTER TABLE public.policy_sync_runs DISABLE TRIGGER analytics_enqueue_history_after_run;

CREATE FUNCTION public.analytics_claim_history() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog, pg_temp
AS $function$
DECLARE
  job analytics_history_private.analytics_history_jobs;
  source_run_id uuid;
  claimed_at timestamptz;
  source_snapshot jsonb;
BEGIN
  -- Serialize short queue transactions without waiting behind another worker.
  IF NOT pg_try_advisory_xact_lock(1300344904, 2) THEN RETURN NULL; END IF;
  BEGIN
    LOCK TABLE public.policy_sync_runs IN SHARE MODE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RETURN NULL;
  END;

  IF NOT analytics_history_private.capture_active() THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.policy_sync_runs WHERE status = 'running') THEN RETURN NULL; END IF;

  SELECT id INTO source_run_id FROM public.policy_sync_runs ORDER BY created_at DESC, id DESC LIMIT 1;
  SELECT * INTO job FROM analytics_history_private.analytics_history_jobs ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  UPDATE analytics_history_private.analytics_history_jobs
     SET status = 'gap', reason = 'superseded', lease_token = NULL, lease_expires_at = NULL
   WHERE status IN ('pending', 'leased')
     AND (revision < job.revision OR run_id IS DISTINCT FROM source_run_id);

  claimed_at := clock_timestamp();
  IF job.run_id IS DISTINCT FROM source_run_id OR job.status IN ('captured', 'gap')
     OR job.lease_expires_at > claimed_at THEN RETURN NULL; END IF;

  -- A failed enqueue on a later state change may leave the latest job behind the source.
  IF NOT EXISTS (
    SELECT 1 FROM public.policy_sync_runs
    WHERE id = job.run_id AND status = 'success' AND emissoes_status = 'success' AND cobrancas_status = 'success'
  ) THEN
    UPDATE analytics_history_private.analytics_history_jobs SET status = 'gap', reason = 'superseded',
      lease_token = NULL, lease_expires_at = NULL WHERE revision = job.revision;
    RETURN NULL;
  END IF;

  IF job.attempts = 3 THEN
    UPDATE analytics_history_private.analytics_history_jobs SET status = 'gap', reason = 'retry_exhausted',
      lease_token = NULL, lease_expires_at = NULL WHERE revision = job.revision;
    RETURN NULL;
  END IF;

  UPDATE analytics_history_private.analytics_history_jobs
     SET status = 'leased', lease_token = gen_random_uuid(), observed_at = claimed_at,
         lease_expires_at = claimed_at + interval '5 minutes', attempts = attempts + 1
   WHERE revision = job.revision RETURNING * INTO job;

  -- One MVCC snapshot for all three operational sources. Proposal data leaves the DB
  -- only for the service worker and is never copied into the history tables.
  SELECT jsonb_build_object(
    'runId', job.run_id, 'leaseToken', job.lease_token, 'observedAt', job.observed_at,
    'policies', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id), '[]'::jsonb) FROM (
      SELECT id, numero_apolice, proposta FROM public.policies
    ) p),
    'endorsements', (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id), '[]'::jsonb) FROM (
      SELECT id, numero_apolice, numero_endosso, proposta, created_at, data_emissao_original
      FROM public.endorsements
    ) e),
    'billing', (SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.id), '[]'::jsonb) FROM (
      SELECT id, numero_apolice, numero_endosso, numero_parcela, id_parcela_seguradora, numero_proposta,
        status_pagamento, situacao_emissao, data_quitacao, data_vencimento, valor_total, updated_at
      FROM public.policy_billing
    ) b)
  ) INTO source_snapshot;
  RETURN source_snapshot;
END;
$function$;

-- Both environments share the same confirmation contract. A holdover run observed
-- after local midnight can establish a new daily position, but not a prior close.
DO $migration$
DECLARE
  gate text := 'IF NOT analytics_history_private.capture_active() THEN RETURN ''stale''; END IF;';
  finish_ddl text := $ddl$
CREATE OR REPLACE FUNCTION %1$I.analytics_finish_history(
  p_run_id uuid, p_lease uuid, p_position jsonb, p_events jsonb, p_forecast jsonb, p_next_forecast jsonb
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog, pg_temp
AS $function$
DECLARE
  job %2$I.analytics_history_jobs;
  captured_at timestamptz;
  observed_day date;
  month_start date;
  next_month_start date;
  forecast jsonb;
  forecast_month date;
  forecast_basis text;
  sanitized_population jsonb;
  population_size integer;
  unique_population_size integer;
  valid_population_size integer;
  population_cents numeric;
BEGIN
  IF NOT pg_try_advisory_xact_lock(1300344904, %3$s) THEN RETURN 'stale'; END IF;
  BEGIN
    LOCK TABLE %1$I.policy_sync_runs IN SHARE MODE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RETURN 'stale';
  END;

  %4$s
  captured_at := clock_timestamp();
  SELECT * INTO job FROM %2$I.analytics_history_jobs
   WHERE run_id = p_run_id AND lease_token = p_lease AND lease_expires_at > captured_at FOR UPDATE;
  IF NOT FOUND THEN RETURN 'stale'; END IF;

  IF job.revision <> (SELECT max(revision) FROM %2$I.analytics_history_jobs)
     OR EXISTS (SELECT 1 FROM %1$I.policy_sync_runs WHERE status = 'running')
     OR NOT EXISTS (
       SELECT 1 FROM (
         SELECT id, status, emissoes_status, cobrancas_status
           FROM %1$I.policy_sync_runs ORDER BY created_at DESC, id DESC LIMIT 1
       ) latest
       WHERE id = job.run_id AND status = 'success' AND emissoes_status = 'success' AND cobrancas_status = 'success'
     ) THEN
    UPDATE %2$I.analytics_history_jobs SET status = 'gap', reason = 'superseded',
      lease_token = NULL, lease_expires_at = NULL WHERE revision = job.revision;
    RETURN 'gap';
  END IF;

  observed_day := (job.observed_at AT TIME ZONE 'America/Fortaleza')::date;
  IF jsonb_typeof(p_position) IS DISTINCT FROM 'object'
     OR (p_position->>'as_of')::date IS DISTINCT FROM observed_day
     OR jsonb_typeof(p_events) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid Analytics history observation' USING ERRCODE = '22023';
  END IF;

  INSERT INTO %2$I.analytics_prospective_positions (
    run_id, revision, observed_at, captured_at, as_of, active_policies, suspended_policies,
    cancelled_policies, assessed_policies, delinquent_policies, threshold_days, population_count,
    identified_count, coverage_key
  )
    SELECT job.run_id, job.revision, job.observed_at, captured_at, observed_day, p.active_policies,
      p.suspended_policies, p.cancelled_policies, p.assessed_policies, p.delinquent_policies, p.threshold_days,
      coalesce(p.population_count, p.active_policies + p.suspended_policies + p.cancelled_policies),
      p.identified_count, p.coverage_key
    FROM jsonb_to_record(p_position) AS p(
      active_policies integer, suspended_policies integer, cancelled_policies integer, assessed_policies integer,
      delinquent_policies integer, threshold_days smallint, population_count integer,
      identified_count integer, coverage_key text
    )
    ON CONFLICT (as_of) DO NOTHING;

  INSERT INTO %2$I.analytics_prospective_events (
    previous_event_id, revision, run_id, policy_id, subject, state, observed_at, as_of,
    effective_on, effective_source, document_id, first_paid_on, evidence_key, event_type
  )
    SELECT previous.id, job.revision, job.run_id, e.policy_id, e.subject, e.state, job.observed_at,
      observed_day, e.effective_on, e.effective_source, e.document_id, e.first_paid_on, e.evidence_key,
      CASE WHEN previous.id IS NULL THEN 'baseline' WHEN previous.state <> e.state THEN 'state' ELSE 'evidence' END
    FROM (
      SELECT DISTINCT * FROM jsonb_to_recordset(p_events) AS event(
        policy_id uuid, subject text, state text, effective_on date, effective_source text,
        document_id uuid, first_paid_on date, evidence_key text
      )
    ) e
    LEFT JOIN LATERAL (
      SELECT id, state, subject, effective_on, effective_source, document_id, first_paid_on, evidence_key
      FROM %2$I.analytics_prospective_events WHERE policy_id = e.policy_id
      ORDER BY revision DESC LIMIT 1
    ) previous ON true
    WHERE previous.id IS NULL OR
      ROW(previous.state, previous.subject, previous.effective_on, previous.effective_source,
          previous.document_id, previous.first_paid_on, previous.evidence_key) IS DISTINCT FROM
      ROW(e.state, e.subject, e.effective_on, e.effective_source, e.document_id, e.first_paid_on, e.evidence_key);

  month_start := date_trunc('month', observed_day)::date;
  next_month_start := (month_start + interval '1 month')::date;
  FOR forecast, forecast_month, forecast_basis IN
    SELECT p_forecast, month_start, CASE WHEN observed_day = month_start THEN 'opening' ELSE 'late' END
    WHERE p_forecast IS NOT NULL
    UNION ALL
    SELECT p_next_forecast, next_month_start, 'prior_close'
    WHERE observed_day = next_month_start - 1
      AND (job.terminal_at AT TIME ZONE 'America/Fortaleza')::date = observed_day
      AND p_next_forecast->>'status' = 'complete'
      AND (p_next_forecast->>'estimated_usd_cents')::numeric = 0
  LOOP
    IF EXISTS (SELECT 1 FROM %2$I.analytics_prospective_forecasts WHERE month = forecast_month) THEN CONTINUE; END IF;
    IF jsonb_typeof(forecast) IS DISTINCT FROM 'object'
       OR (forecast->>'month')::date IS DISTINCT FROM forecast_month
       OR (forecast->>'as_of')::date IS DISTINCT FROM observed_day
       OR jsonb_typeof(forecast->'population') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Invalid Analytics forecast observation' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(jsonb_agg(jsonb_build_object('key', key, 'dueDate', "dueDate", 'date', date, 'usdCents', "usdCents")
                              ORDER BY key), '[]'::jsonb),
      count(*), count(DISTINCT key), coalesce(sum("usdCents"), 0),
      count(*) FILTER (WHERE length(key) <= 512 AND (
          key ~ '^billing:[^:[:space:]]+:[0-9]{6}:.+$' OR
          key ~ '^renewal:[^:[:space:]]+:[0-9]{4}-[0-9]{2}-[0-9]{2}:(monthly|annual)$'
        ) AND isfinite("dueDate") AND "dueDate" < forecast_month + interval '1 month'
          AND (date IS NULL OR date_trunc('month', date)::date = forecast_month)
          AND "usdCents" BETWEEN 0 AND 9007199254740991)
    INTO sanitized_population, population_size, unique_population_size, population_cents, valid_population_size
    FROM jsonb_to_recordset(forecast->'population') AS member(key text, "dueDate" date, date date, "usdCents" bigint);

    IF population_size <> valid_population_size OR population_size <> unique_population_size
       OR population_cents IS DISTINCT FROM (forecast->>'regular_usd_cents')::numeric + (forecast->>'at_risk_usd_cents')::numeric THEN
      RAISE EXCEPTION 'Invalid Analytics forecast population' USING ERRCODE = '22023';
    END IF;

    INSERT INTO %2$I.analytics_prospective_forecasts (
      month, revision, run_id, as_of, observed_at, captured_at, basis, threshold_days,
      regular_usd_cents, at_risk_usd_cents, estimated_usd_cents, status, population
    )
      SELECT forecast_month, job.revision, job.run_id, observed_day, job.observed_at, captured_at,
        forecast_basis, f.threshold_days, f.regular_usd_cents, f.at_risk_usd_cents,
        f.estimated_usd_cents, f.status, sanitized_population
      FROM jsonb_to_record(forecast) AS f(
        threshold_days smallint, regular_usd_cents bigint, at_risk_usd_cents bigint, estimated_usd_cents bigint, status text
      )
      ON CONFLICT (month) DO NOTHING;
  END LOOP;

  UPDATE %2$I.analytics_history_jobs SET status = 'captured', lease_token = NULL, lease_expires_at = NULL
    WHERE revision = job.revision;
  RETURN 'captured';
END;
$function$;
$ddl$;
BEGIN
  EXECUTE format(finish_ddl, 'homolog', 'homolog', 1, '');
  EXECUTE format(finish_ddl, 'public', 'analytics_history_private', 2, gate);
END;
$migration$;

CREATE FUNCTION public.analytics_fail_history(p_run_id uuid, p_lease uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog, pg_temp
AS $function$
BEGIN
  IF NOT pg_try_advisory_xact_lock(1300344904, 2) THEN RETURN false; END IF;
  BEGIN
    LOCK TABLE public.policy_sync_runs IN SHARE MODE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RETURN false;
  END;
  IF NOT analytics_history_private.capture_active() THEN RETURN false; END IF;
  UPDATE analytics_history_private.analytics_history_jobs SET
    status = CASE WHEN attempts = 3 THEN 'gap' ELSE 'pending' END,
    reason = CASE WHEN attempts = 3 THEN 'retry_exhausted' END,
    lease_token = NULL, lease_expires_at = NULL
  WHERE run_id = p_run_id AND lease_token = p_lease AND lease_expires_at > clock_timestamp();
  RETURN FOUND;
END;
$function$;

CREATE FUNCTION public.analytics_read_history(p_section text DEFAULT 'all') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO pg_catalog, pg_temp
AS $function$
BEGIN
  IF p_section IS NULL OR p_section NOT IN ('all', 'positions', 'forecasts', 'events', 'gaps') THEN
    RAISE EXCEPTION 'Invalid Analytics history section' USING ERRCODE = '22023';
  END IF;
  RETURN CASE WHEN p_section IN ('all', 'positions') THEN jsonb_build_object(
      'positions', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.as_of), '[]'::jsonb)
        FROM analytics_history_private.analytics_prospective_positions p)) ELSE '{}'::jsonb END
    || CASE WHEN p_section IN ('all', 'forecasts') THEN jsonb_build_object(
      'forecasts', (SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.month), '[]'::jsonb)
        FROM analytics_history_private.analytics_prospective_forecasts f)) ELSE '{}'::jsonb END
    || CASE WHEN p_section IN ('all', 'events') THEN jsonb_build_object(
      'events', (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.revision, e.id), '[]'::jsonb)
        FROM analytics_history_private.analytics_prospective_events e)) ELSE '{}'::jsonb END
    || CASE WHEN p_section IN ('all', 'gaps') THEN jsonb_build_object(
      'gaps', (SELECT coalesce(jsonb_agg(to_jsonb(g) ORDER BY g.revision), '[]'::jsonb) FROM (
        SELECT revision, run_id, (terminal_at AT TIME ZONE 'America/Fortaleza')::date AS as_of,
          coalesce(observed_at, terminal_at) AS observed_at, reason
        FROM analytics_history_private.analytics_history_jobs WHERE status = 'gap'
      ) g)) ELSE '{}'::jsonb END;
END;
$function$;

REVOKE ALL ON FUNCTION
  public.analytics_claim_history(), public.analytics_finish_history(uuid, uuid, jsonb, jsonb, jsonb, jsonb),
  public.analytics_fail_history(uuid, uuid), public.analytics_read_history(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.analytics_claim_history(), public.analytics_finish_history(uuid, uuid, jsonb, jsonb, jsonb, jsonb),
  public.analytics_fail_history(uuid, uuid), public.analytics_read_history(text)
  TO service_role;

COMMIT;
