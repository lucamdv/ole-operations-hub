BEGIN;

CREATE TABLE homolog.analytics_portfolio_positions (
  as_of date PRIMARY KEY,
  captured_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  active_policies integer NOT NULL CHECK (active_policies >= 0),
  suspended_policies integer NOT NULL CHECK (suspended_policies >= 0),
  cancelled_policies integer NOT NULL CHECK (cancelled_policies >= 0),
  assessed_policies integer NOT NULL CHECK (assessed_policies BETWEEN 0 AND active_policies),
  delinquent_policies integer NOT NULL CHECK (delinquent_policies BETWEEN 0 AND assessed_policies),
  threshold_days smallint NOT NULL CHECK (threshold_days BETWEEN 1 AND 365),
  CHECK (as_of = (captured_at AT TIME ZONE 'America/Fortaleza')::date)
);

ALTER TABLE homolog.analytics_portfolio_positions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE homolog.analytics_portfolio_positions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE homolog.analytics_portfolio_positions TO service_role;
GRANT INSERT (
  as_of, active_policies, suspended_policies, cancelled_policies,
  assessed_policies, delinquent_policies, threshold_days
) ON TABLE homolog.analytics_portfolio_positions TO service_role;

COMMIT;
