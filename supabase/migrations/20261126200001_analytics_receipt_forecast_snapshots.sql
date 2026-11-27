BEGIN;

CREATE TABLE homolog.analytics_receipt_forecast_snapshots (
  month date PRIMARY KEY,
  as_of date NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  threshold_days smallint NOT NULL CHECK (threshold_days BETWEEN 1 AND 365),
  regular_usd_cents bigint NOT NULL CHECK (regular_usd_cents BETWEEN 0 AND 9007199254740991),
  at_risk_usd_cents bigint NOT NULL CHECK (at_risk_usd_cents BETWEEN 0 AND 9007199254740991),
  estimated_usd_cents bigint NOT NULL CHECK (estimated_usd_cents >= 0),
  status text NOT NULL CHECK (status IN ('complete', 'partial')),
  CHECK (month = date_trunc('month', as_of)::date),
  CHECK (as_of = (captured_at AT TIME ZONE 'America/Fortaleza')::date),
  CHECK (regular_usd_cents + at_risk_usd_cents <= 9007199254740991),
  CHECK (estimated_usd_cents <= regular_usd_cents + at_risk_usd_cents)
);

ALTER TABLE homolog.analytics_receipt_forecast_snapshots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE homolog.analytics_receipt_forecast_snapshots
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE homolog.analytics_receipt_forecast_snapshots TO service_role;
GRANT INSERT (
  month, as_of, threshold_days, regular_usd_cents, at_risk_usd_cents, estimated_usd_cents, status
) ON TABLE homolog.analytics_receipt_forecast_snapshots TO service_role;

COMMIT;
