DO $migration$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['public', 'homolog']
  LOOP
    EXECUTE format($ddl$
      ALTER TABLE %1$I.endorsements
        ADD COLUMN data_emissao_original timestamptz(6),
        ADD CONSTRAINT original_emission_on_original_document
          CHECK (data_emissao_original IS NULL OR
                 (numero_endosso = '000000' AND isfinite(data_emissao_original)));

      CREATE TABLE %1$I.original_emission_observations (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        endorsement_id uuid NOT NULL REFERENCES %1$I.endorsements(id) ON DELETE CASCADE,
        batch_id uuid NOT NULL,
        operation text NOT NULL CHECK (operation IN ('sync', 'apply', 'rollback')),
        outcome text NOT NULL CHECK (outcome IN ('filled', 'confirmed', 'conflict', 'reverted', 'preserved')),
        previous_date timestamptz(6),
        observed_dates timestamptz(6)[] NOT NULL,
        observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE (endorsement_id, batch_id, operation, observed_dates)
      );
      ALTER TABLE %1$I.original_emission_observations ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON %1$I.original_emission_observations FROM PUBLIC, anon, authenticated, service_role;

      CREATE FUNCTION %1$I.reconcile_original_emission(
        p_policy_number text, p_batch_id uuid, p_operation text, p_dates timestamptz[]
      ) RETURNS text
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path TO pg_catalog, pg_temp
      AS $function$
      DECLARE
        document_id uuid;
        current_date_value timestamptz;
        candidates timestamptz[];
        applied %1$I.original_emission_observations;
        result text;
      BEGIN
        IF p_operation IS NULL OR p_operation NOT IN ('sync', 'apply', 'rollback')
           OR p_batch_id IS NULL OR nullif(btrim(p_policy_number), '') IS NULL
           OR EXISTS (SELECT 1 FROM unnest(p_dates) AS n(value) WHERE value IS NULL OR NOT isfinite(value))
        THEN
          RAISE EXCEPTION 'Invalid original emission observation' USING ERRCODE = '22023';
        END IF;
        SELECT coalesce(array_agg(DISTINCT value ORDER BY value), ARRAY[]::timestamptz[])
          INTO candidates FROM unnest(p_dates) AS n(value);

        IF p_operation = 'sync' AND cardinality(candidates) = 0 THEN
          RETURN 'no_evidence';
        END IF;
        IF (p_operation = 'apply' AND cardinality(candidates) <> 1)
           OR (p_operation = 'rollback' AND cardinality(candidates) <> 0)
        THEN
          RAISE EXCEPTION 'Invalid dates for original emission operation' USING ERRCODE = '22023';
        END IF;

        SELECT e.id, e.data_emissao_original INTO document_id, current_date_value
          FROM %1$I.policies p JOIN %1$I.endorsements e ON e.policy_id = p.id
         WHERE p.numero_apolice = p_policy_number
           AND e.numero_apolice = p.numero_apolice AND e.numero_endosso = '000000'
         FOR UPDATE OF e;
        IF NOT FOUND THEN RETURN 'missing'; END IF;

        SELECT o.outcome INTO result
          FROM %1$I.original_emission_observations o
         WHERE o.endorsement_id = document_id AND o.batch_id = p_batch_id
           AND o.operation = p_operation AND o.observed_dates = candidates;
        IF FOUND THEN RETURN 'already_recorded'; END IF;

        IF p_operation = 'rollback' THEN
          SELECT o.* INTO applied
            FROM %1$I.original_emission_observations o
           WHERE o.endorsement_id = document_id AND o.batch_id = p_batch_id
             AND o.operation = 'apply' AND o.outcome = 'filled'
           ORDER BY o.id DESC LIMIT 1;
          IF NOT FOUND THEN RETURN 'nothing_to_revert'; END IF;
          IF current_date_value IS DISTINCT FROM applied.observed_dates[1] OR EXISTS (
            SELECT 1 FROM %1$I.original_emission_observations newer
             WHERE newer.endorsement_id = document_id AND newer.id > applied.id
               AND newer.outcome IN ('filled', 'confirmed', 'reverted')
          ) THEN
            result := 'preserved';
          ELSE
            UPDATE %1$I.endorsements SET data_emissao_original = applied.previous_date
             WHERE id = document_id;
            result := 'reverted';
          END IF;
        ELSIF cardinality(candidates) > 1 OR
              (current_date_value IS NOT NULL AND current_date_value IS DISTINCT FROM candidates[1]) THEN
          result := 'conflict';
        ELSIF current_date_value IS NULL THEN
          UPDATE %1$I.endorsements SET data_emissao_original = candidates[1] WHERE id = document_id;
          result := 'filled';
        ELSE
          result := 'confirmed';
        END IF;

        INSERT INTO %1$I.original_emission_observations
          (endorsement_id, batch_id, operation, outcome, previous_date, observed_dates)
        VALUES (document_id, p_batch_id, p_operation, result, current_date_value, candidates);
        RETURN result;
      END;
      $function$;

      REVOKE ALL ON FUNCTION %1$I.reconcile_original_emission(text,uuid,text,timestamptz[])
        FROM PUBLIC, anon, authenticated;
      GRANT EXECUTE ON FUNCTION %1$I.reconcile_original_emission(text,uuid,text,timestamptz[])
        TO service_role;
    $ddl$, target);
  END LOOP;
END;
$migration$;
