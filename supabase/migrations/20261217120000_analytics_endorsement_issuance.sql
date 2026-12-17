DO $migration$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['public', 'homolog']
  LOOP
    EXECUTE format($ddl$
      ALTER TABLE %1$I.endorsements
        ADD COLUMN data_emissao_documento timestamptz(6),
        ADD CONSTRAINT endorsement_emission_on_endorsement
          CHECK (data_emissao_documento IS NULL OR
            (numero_endosso ~ '^[0-9]{6}$' AND numero_endosso <> '000000' AND isfinite(data_emissao_documento)));

      CREATE FUNCTION %1$I.reconcile_endorsement_emission(
        p_policy_number text, p_sequence text, p_batch_id uuid, p_dates timestamptz[]
      ) RETURNS text
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path TO pg_catalog, pg_temp
      AS $function$
      DECLARE
        document_id uuid;
        current_date_value timestamptz;
        candidates timestamptz[];
        result text;
      BEGIN
        IF p_policy_number IS NULL OR p_policy_number !~ '^[0-9]{24}000000$'
           OR p_sequence IS NULL OR p_sequence !~ '^[0-9]{6}$' OR p_sequence = '000000'
           OR p_batch_id IS NULL
           OR EXISTS (SELECT 1 FROM unnest(p_dates) AS n(value) WHERE value IS NULL OR NOT isfinite(value))
        THEN
          RAISE EXCEPTION 'Invalid endorsement emission observation' USING ERRCODE = '22023';
        END IF;

        SELECT coalesce(array_agg(DISTINCT value ORDER BY value), ARRAY[]::timestamptz[])
          INTO candidates FROM unnest(p_dates) AS n(value);
        IF cardinality(candidates) = 0 THEN RETURN 'no_evidence'; END IF;

        SELECT e.id, e.data_emissao_documento INTO document_id, current_date_value
          FROM %1$I.policies p JOIN %1$I.endorsements e ON e.policy_id = p.id
         WHERE p.numero_apolice = p_policy_number AND e.numero_apolice = p_policy_number
           AND e.numero_endosso = p_sequence
         FOR UPDATE OF e;
        IF NOT FOUND THEN RETURN 'missing'; END IF;

        IF EXISTS (SELECT 1 FROM %1$I.original_emission_observations o
          WHERE o.endorsement_id = document_id AND o.batch_id = p_batch_id
            AND o.operation = 'sync' AND o.observed_dates = candidates)
        THEN RETURN 'already_recorded'; END IF;

        IF cardinality(candidates) > 1 OR
           (current_date_value IS NOT NULL AND current_date_value IS DISTINCT FROM candidates[1]) THEN
          result := 'conflict';
        ELSIF current_date_value IS NULL THEN
          UPDATE %1$I.endorsements SET data_emissao_documento = candidates[1] WHERE id = document_id;
          result := 'filled';
        ELSE
          result := 'confirmed';
        END IF;

        INSERT INTO %1$I.original_emission_observations
          (endorsement_id, batch_id, operation, outcome, previous_date, observed_dates)
        VALUES (document_id, p_batch_id, 'sync', result, current_date_value, candidates);
        RETURN result;
      END;
      $function$;

      REVOKE ALL ON FUNCTION %1$I.reconcile_endorsement_emission(text,text,uuid,timestamptz[])
        FROM PUBLIC, anon, authenticated, service_role;

      CREATE FUNCTION %1$I.reconcile_endorsement_emissions(p_batch_id uuid, p_documents jsonb)
      RETURNS jsonb
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path TO pg_catalog, pg_temp
      AS $function$
      DECLARE
        document record;
        outcome text;
        filled integer := 0;
        conflicted integer := 0;
        missing integer := 0;
      BEGIN
        FOR document IN
          SELECT d.policy, d.sequence, d.dates FROM jsonb_to_recordset(p_documents)
            AS d(policy text, sequence text, dates timestamptz[])
          ORDER BY d.policy, d.sequence
        LOOP
          outcome := %1$I.reconcile_endorsement_emission(document.policy, document.sequence, p_batch_id, document.dates);
          CASE outcome
            WHEN 'filled' THEN filled := filled + 1;
            WHEN 'conflict' THEN conflicted := conflicted + 1;
            WHEN 'missing' THEN missing := missing + 1;
            ELSE NULL;
          END CASE;
        END LOOP;
        RETURN jsonb_build_object('filled', filled, 'conflicted', conflicted, 'missing', missing);
      END;
      $function$;

      REVOKE ALL ON FUNCTION %1$I.reconcile_endorsement_emissions(uuid,jsonb)
        FROM PUBLIC, anon, authenticated;
      GRANT EXECUTE ON FUNCTION %1$I.reconcile_endorsement_emissions(uuid,jsonb)
        TO service_role;
    $ddl$, target);
  END LOOP;
END;
$migration$;
