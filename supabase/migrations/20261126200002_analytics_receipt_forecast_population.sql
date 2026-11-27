BEGIN;

ALTER TABLE homolog.analytics_receipt_forecast_snapshots
  ADD COLUMN population jsonb CHECK (population IS NULL OR jsonb_typeof(population) = 'array');

GRANT INSERT (population) ON TABLE homolog.analytics_receipt_forecast_snapshots TO service_role;

COMMIT;
