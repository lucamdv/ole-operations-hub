\set ON_ERROR_STOP on
SELECT (:'target' IN ('public', 'homolog')) AS valid_target \gset
\if :valid_target
\else
  \echo 'Escolha o schema public ou homolog.'
  \quit 3
\endif

BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

WITH documents AS (
  SELECT e.*, to_jsonb(e) AS doc,
    CASE
      WHEN numero_endosso = '000000' THEN 'original'
      WHEN proposta ? 'endosso_A' THEN 'A'
      WHEN proposta ? 'endosso_B' THEN 'B'
      WHEN proposta ? 'endosso_C' THEN 'C'
      WHEN proposta ? 'endosso_D' THEN 'D'
      ELSE 'sem-tipo'
    END AS kind
  FROM :"target".endorsements e
), covered AS (
  SELECT *, nullif(doc->>CASE WHEN kind = 'original' THEN 'data_emissao_original' ELSE 'data_emissao_documento' END, '')::timestamptz AS assigned,
    proposta->('endosso_' || kind)->>'data_emissao' AS archived
  FROM documents
), grouped AS (
  SELECT kind, count(*) AS total, count(assigned) AS assigned,
    count(*) FILTER (WHERE assigned IS NULL) AS missing,
    count(*) FILTER (WHERE nullif(btrim(archived), '') IS NOT NULL) AS archive_field_present,
    count(*) FILTER (WHERE (kind = 'original' AND doc->>'data_emissao_documento' IS NOT NULL)
      OR (kind <> 'original' AND doc->>'data_emissao_original' IS NOT NULL)) AS wrong_column
  FROM covered GROUP BY kind
), fingerprints AS (
  SELECT CASE WHEN kind = 'original' THEN 'original' ELSE 'endorsement' END AS population,
    encode(sha256(convert_to(string_agg(
      numero_apolice || '|' || numero_endosso, E'\n' ORDER BY numero_apolice COLLATE "C", numero_endosso COLLATE "C"
    ), 'UTF8')), 'hex') AS identity_sha256,
    encode(sha256(convert_to(coalesce(string_agg(
      numero_apolice || '|' || numero_endosso || '|' || to_char(assigned AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      E'\n' ORDER BY numero_apolice COLLATE "C", numero_endosso COLLATE "C"
    ) FILTER (WHERE assigned IS NOT NULL), ''), 'UTF8')), 'hex') AS persisted_dates_sha256
  FROM covered GROUP BY 1
), catalogue AS (
  SELECT jsonb_build_object(
    'columns', (SELECT jsonb_object_agg(a.attname, format_type(a.atttypid,a.atttypmod))
      FROM pg_attribute a WHERE a.attrelid = to_regclass(format('%I.endorsements', :'target'))
        AND NOT a.attisdropped AND a.attname IN ('data_emissao_original','data_emissao_documento')),
    'constraints', (SELECT jsonb_object_agg(c.conname, jsonb_build_object('validated', c.convalidated, 'definition', pg_get_constraintdef(c.oid)))
      FROM pg_constraint c WHERE c.conrelid = to_regclass(format('%I.endorsements', :'target'))
        AND c.conname IN ('original_emission_on_original_document','endorsement_emission_on_endorsement')),
    'rpc', (SELECT jsonb_object_agg(p.proname, jsonb_build_object('service',has_function_privilege('service_role',p.oid,'EXECUTE'),
      'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),
      'definer',p.prosecdef,'settings',p.proconfig,'sha256',encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')))
      FROM pg_proc p WHERE p.pronamespace = to_regnamespace(:'target')
        AND p.proname IN ('reconcile_original_emission','reconcile_endorsement_emission','reconcile_endorsement_emissions')),
    'observations', (SELECT jsonb_build_object('rls',c.relrowsecurity,
      'service_read',has_table_privilege('service_role',c.oid,'SELECT'),
      'anon_read',has_table_privilege('anon',c.oid,'SELECT'),
      'authenticated_read',has_table_privilege('authenticated',c.oid,'SELECT'))
      FROM pg_class c WHERE c.oid = to_regclass(format('%I.original_emission_observations', :'target'))),
    'prospective_trigger', (SELECT tgenabled FROM pg_trigger
      WHERE tgrelid = to_regclass(format('%I.policy_sync_runs', :'target')) AND tgname = 'analytics_enqueue_history_after_run')
  ) AS value
)
SELECT jsonb_build_object(
  'snapshot', statement_timestamp(), 'database', current_database(), 'schema', :'target',
  'tls', (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()),
  'counts', (SELECT coalesce(jsonb_object_agg(kind, to_jsonb(g) - 'kind'), '{}'::jsonb) FROM grouped g),
  'fingerprints', (SELECT coalesce(jsonb_object_agg(population, to_jsonb(f) - 'population'), '{}'::jsonb) FROM fingerprints f),
  'catalogue', (SELECT value FROM catalogue),
  'policy_count', (SELECT count(*) FROM :"target".policies),
  'billing_count', (SELECT count(*) FROM :"target".policy_billing),
  'original_identity_gaps', (SELECT count(*) FROM :"target".policies p WHERE 1 <> (SELECT count(*) FROM documents d
    WHERE d.policy_id = p.id AND d.numero_apolice = p.numero_apolice AND d.numero_endosso = '000000')),
  'duplicate_document_keys', (SELECT count(*) FROM (SELECT numero_apolice, numero_endosso FROM documents GROUP BY 1,2 HAVING count(*) <> 1) d),
  'operational_fingerprints', jsonb_build_object(
    'policies', (SELECT encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(p) ORDER BY id),'[]'::jsonb)::text,'UTF8')),'hex') FROM :"target".policies p),
    'documents', (SELECT encode(sha256(convert_to(coalesce(jsonb_agg(doc - 'data_emissao_original' - 'data_emissao_documento' ORDER BY id),'[]'::jsonb)::text,'UTF8')),'hex') FROM documents),
    'billing', (SELECT encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(b) ORDER BY id),'[]'::jsonb)::text,'UTF8')),'hex') FROM :"target".policy_billing b)
  )
);

ROLLBACK;
