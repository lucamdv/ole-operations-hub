import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";

const pgliteModule = process.env.ENV_PGLITE_MODULE;
const migrations = new URL("../supabase/migrations/", import.meta.url);

test("analytics prospective history on PostgreSQL 17", {
  skip: !pgliteModule && !process.env.ENV_REQUIRE_DATABASE_TESTS
    ? "Set ENV_PGLITE_MODULE to run against disposable PostgreSQL 17"
    : false,
}, async (t) => {
  assert.ok(pgliteModule, "ENV_REQUIRE_DATABASE_TESTS requires ENV_PGLITE_MODULE");
  const { PGlite } = await import(pathToFileURL(pgliteModule).href);
  const db = new PGlite();
  t.after(() => db.close());
  assert.match((await db.query("SELECT version() AS version")).rows[0].version, /^PostgreSQL 17\./);

  // Synthetic source tables use the operational schema, including the prior Analytics migrations.
  const baselineTest = await readFile(new URL("./env-migration.test.mjs", import.meta.url), "utf8");
  const baseline = baselineTest.match(/const BASELINE_OPERATIONAL_SCHEMA = String.raw`([^`]+)`;/)?.[1];
  assert.ok(baseline, "Operational catalog fixture is available");
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
    CREATE TABLE public.user_roles (user_id uuid NOT NULL REFERENCES auth.users(id), role text NOT NULL);
  `);
  await db.exec(baseline);
  const migrationNames = (await readdir(migrations)).filter((name) =>
    /_env_01_homolog_schema\.sql$|_analytics_.*\.sql$/.test(name),
  ).sort();
  for (const name of migrationNames) {
    await db.exec(await readFile(new URL(name, migrations), "utf8"));
  }

  const value = async (query, args) => (await db.query(query, args)).rows[0].value;
  const read = (section = "all") => value("SELECT homolog.analytics_read_history($1) AS value", [section]);
  const claim = () => value("SELECT homolog.analytics_claim_history() AS value");
  const fail = (lease) => value("SELECT homolog.analytics_fail_history($1, $2) AS value", [lease.runId, lease.leaseToken]);
  const finish = (lease, position, events = [], forecast = null, nextForecast = null) => value(
    "SELECT homolog.analytics_finish_history($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb) AS value",
    [lease.runId, lease.leaseToken, JSON.stringify(position), JSON.stringify(events),
      forecast && JSON.stringify(forecast), nextForecast && JSON.stringify(nextForecast)],
  );
  const newRun = (status = "running", emissions = "running", billing = "running") => value(
    `INSERT INTO homolog.policy_sync_runs (created_at, status, emissoes_status, cobrancas_status)
     VALUES (clock_timestamp(), $1, $2, $3) RETURNING id AS value`, [status, emissions, billing],
  );
  const terminal = (run, status, emissions = "success", billing = "success") => db.query(
    `UPDATE homolog.policy_sync_runs SET status = $2, emissoes_status = $3, cobrancas_status = $4,
       finished_at = clock_timestamp() WHERE id = $1`, [run, status, emissions, billing],
  );
  // Set only the disposable lease's observation time so boundary cases are deterministic.
  const observeAt = (lease, time) => db.query(
    "UPDATE homolog.analytics_history_jobs SET observed_at = $2 WHERE lease_token = $1", [lease.leaseToken, time],
  );
  const position = (asOf, active = 1) => ({
    as_of: asOf, active_policies: active, suspended_policies: 0, cancelled_policies: 0,
    assessed_policies: active, delinquent_policies: 0, threshold_days: 30,
    population_count: active, identified_count: active, coverage_key: "homolog-synchronized-v1",
  });
  const forecast = (month, asOf, amount = 100) => ({
    month, as_of: asOf, threshold_days: 30, regular_usd_cents: amount, at_risk_usd_cents: 0,
    estimated_usd_cents: 0, status: "complete",
    population: [{ key: "billing:TEST-POLICY:000000:1", dueDate: month, date: month, usdCents: amount }],
  });
  assert.deepEqual(await read(), { positions: [], forecasts: [], events: [], gaps: [] });

  await t.test("history functions are callable exclusively by service_role and isolate sections", async () => {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const acl = (await db.query(`
        SELECT p.proname, has_function_privilege($1, p.oid, 'EXECUTE') AS allowed
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'homolog' AND p.proname IN (
          'analytics_enqueue_history', 'analytics_claim_history', 'analytics_finish_history',
          'analytics_fail_history', 'analytics_read_history'
        ) ORDER BY proname`, [role])).rows;
      assert.equal(acl.length, 5);
      assert.equal(acl.filter((entry) => entry.allowed).length, role === "service_role" ? 4 : 0);
      assert.equal(acl.find((entry) => entry.proname === "analytics_enqueue_history").allowed, false);
      const tables = (await db.query(`
        SELECT c.relrowsecurity, has_table_privilege($1, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS allowed
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'homolog' AND c.relkind = 'r'
          AND (c.relname LIKE 'analytics_prospective_%' OR c.relname = 'analytics_history_jobs')`, [role])).rows;
      assert.equal(tables.length, 4);
      assert.ok(tables.every((table) => table.relrowsecurity && !table.allowed));
    }
    await db.exec("SET ROLE authenticated");
    await assert.rejects(read("forecasts"), /permission denied/i);
    await db.exec("SET ROLE service_role");
    assert.deepEqual(await read("forecasts"), { forecasts: [] });
    await assert.rejects(read("other"), /Invalid Analytics history section/);
    await db.exec("RESET ROLE");
  });

  await t.test("outbox rolls back alongside the sync and does not observe production", async () => {
    await db.exec("BEGIN");
    const id = await newRun();
    assert.equal(await claim(), null);
    await terminal(id, "success");
    assert.equal(await value("SELECT count(*)::int AS value FROM homolog.analytics_history_jobs"), 1);
    await db.exec("ROLLBACK");
    await db.exec("INSERT INTO public.policy_sync_runs (status, emissoes_status, cobrancas_status) VALUES ('success', 'success', 'success')");
    assert.equal(await value("SELECT count(*)::int AS value FROM homolog.analytics_history_jobs"), 0);
    assert.equal(await claim(), null);
  });

  const policyId = await value(`
    INSERT INTO homolog.policies (numero_apolice, proposta) VALUES ('TEST-POLICY', '{"fixture":"test-only"}')
    RETURNING id AS value`);
  const documentId = await value(`
    INSERT INTO homolog.endorsements (policy_id, numero_apolice, numero_endosso, proposta)
    VALUES ($1, 'TEST-POLICY', '000000', '{"fixture":"test-document"}') RETURNING id AS value`, [policyId]);
  await db.exec(`INSERT INTO homolog.policy_billing (
    numero_apolice, numero_endosso, numero_parcela, status_pagamento, situacao_emissao, valor_total)
    VALUES ('TEST-POLICY', '000000', '1', 'Aberta', 'Ativa', 1)`);
  const active = { policy_id: policyId, subject: "v1:" + "a".repeat(64), state: "ATIVA",
    document_id: documentId, evidence_key: "a".repeat(64), first_paid_on: "2025-10-01" };

  await t.test("partial recovery leases an atomic snapshot and stale or invalid finishes do not persist facts", async () => {
    const run = await newRun();
    await terminal(run, "partial", "success", "partial");
    assert.equal(await claim(), null);
    assert.equal((await read("gaps")).gaps.at(-1).reason, "partial");
    await terminal(run, "success", "success", "partial");
    assert.equal(await claim(), null);
    assert.equal((await read("gaps")).gaps.at(-1).reason, "incomplete");
    await terminal(run, "success");
    await terminal(run, "success"); // Repeated terminal callbacks leave one claimable revision.
    await db.exec("SET ROLE service_role");
    const lease = await claim();
    assert.equal(lease.runId, run);
    assert.ok(Number.isFinite(Date.parse(lease.observedAt)));
    assert.deepEqual(lease.policies, [{ id: policyId, numero_apolice: "TEST-POLICY", proposta: { fixture: "test-only" } }]);
    assert.equal(lease.endorsements[0].id, documentId);
    assert.deepEqual(lease.endorsements[0].proposta, { fixture: "test-document" });
    assert.equal(lease.billing[0].numero_parcela, "1");
    assert.ok(lease.billing[0].id);
    assert.equal(await claim(), null);
    assert.equal(await finish({ ...lease, leaseToken: documentId }, {}), "stale");
    await db.exec("RESET ROLE");
    await observeAt(lease, "2025-11-01T02:59:59Z");
    await db.exec("SET ROLE service_role");
    await assert.rejects(finish(lease, position("2025-11-01")), /Invalid Analytics history observation/);
    await assert.rejects(
      finish(lease, position("2025-10-31"), [active], { ...forecast("2025-10-01", "2025-10-31"), population: [] }),
      /Invalid Analytics forecast population/,
    );
    assert.deepEqual(await read("positions"), { positions: [] });
    assert.deepEqual(await read("events"), { events: [] });
    assert.equal(await finish(lease, position("2025-10-31"), [active, active],
      forecast("2025-10-01", "2025-10-31"), { ...forecast("2025-11-01", "2025-10-31"), status: "partial" }), "captured");
    assert.equal(await finish(lease, position("2025-10-31", 5), [active]), "stale");
    assert.equal(await claim(), null);
    const history = await read();
    assert.equal(history.positions[0].run_id, run);
    assert.equal(history.positions[0].as_of, "2025-10-31");
    assert.equal(history.events.length, 1);
    assert.equal(history.events[0].event_type, "baseline");
    assert.equal(history.events[0].effective_on, null);
    assert.equal(history.forecasts[0].basis, "late");
    assert.equal(history.forecasts.length, 1);
    await db.exec("RESET ROLE");
  });

  await t.test("a late same-day revision can freeze a certified prior close and observations stay append-only", async () => {
    const cancelled = { ...active, state: "CANCELADA", evidence_key: "b".repeat(64) };
    const sameDayRun = await newRun("success", "success", "success");
    const sameDay = await claim();
    assert.equal(sameDay.runId, sameDayRun);
    await observeAt(sameDay, "2025-11-01T02:59:59.5Z");
    const next = forecast("2025-11-01", "2025-10-31", 250);
    next.population[0].raw = "never persisted";
    assert.equal(await finish(sameDay, position("2025-10-31", 5), [active],
      forecast("2025-10-01", "2025-10-31", 250), next), "captured");
    const afterClose = await read();
    assert.equal(afterClose.positions.length, 1);
    assert.equal(afterClose.positions[0].active_policies, 1);
    assert.equal(afterClose.events.length, 1);
    assert.equal(afterClose.forecasts[0].regular_usd_cents, 100);
    assert.equal(afterClose.forecasts[1].basis, "prior_close");
    assert.equal(afterClose.forecasts[1].as_of, "2025-10-31");
    assert.equal(afterClose.forecasts[1].run_id, sameDayRun);
    assert.equal(afterClose.forecasts[1].regular_usd_cents, 250);
    assert.ok(!("raw" in afterClose.forecasts[1].population[0]));

    await newRun("success", "success", "success");
    const overnight = await claim();
    await observeAt(overnight, "2025-11-01T03:00:01Z");
    assert.equal(await finish(overnight, position("2025-11-01"), [cancelled],
      forecast("2025-11-01", "2025-11-01", 300), forecast("2025-12-01", "2025-11-01", 300)), "captured");
    await newRun("success", "success", "success");
    const resumed = await claim();
    await observeAt(resumed, "2025-11-02T03:00:01Z");
    assert.equal(await finish(resumed, position("2025-11-02"), [active]), "captured");
    const history = await read();
    assert.equal(history.positions.length, 3);
    assert.deepEqual(history.forecasts, afterClose.forecasts);
    assert.deepEqual(history.events.map(({ state, event_type }) => [state, event_type]),
      [["ATIVA", "baseline"], ["CANCELADA", "state"], ["ATIVA", "state"]]);
    assert.equal(history.events[2].previous_event_id, history.events[1].id);
    assert.equal(history.events[2].evidence_key, history.events[0].evidence_key);
    assert.equal((await read("forecasts")).events, undefined);
  });

  await t.test("newer revisions create gaps and expired leases rotate until retry exhaustion", async () => {
    const older = await newRun("success", "success", "success");
    const itsLease = await claim();
    const nextRun = await newRun();
    assert.equal(await claim(), null);
    assert.equal(await finish(itsLease, {}), "gap");
    await terminal(nextRun, "cancelled");
    const backlog = await newRun("success", "success", "success");
    const latest = await newRun("success", "success", "success");
    const first = await claim();
    assert.equal(first.runId, latest);
    await db.query(`UPDATE homolog.analytics_history_jobs SET lease_expires_at = clock_timestamp() - interval '1 second'
      WHERE lease_token = $1`, [first.leaseToken]);
    assert.equal(await finish(first, {}), "stale");
    assert.equal(await fail(first), false);
    const second = await claim();
    assert.notEqual(second.leaseToken, first.leaseToken);
    assert.equal(await fail(second), true);
    const third = await claim();
    assert.notEqual(third.leaseToken, second.leaseToken);
    assert.equal(await fail(third), true);
    assert.equal(await claim(), null);
    const gaps = (await read("gaps")).gaps;
    assert.equal(gaps.find(({ run_id }) => run_id === older).reason, "superseded");
    assert.equal(gaps.find(({ run_id }) => run_id === nextRun).reason, "cancelled");
    assert.equal(gaps.find(({ run_id }) => run_id === backlog).reason, "superseded");
    assert.equal(gaps.find(({ run_id }) => run_id === latest).reason, "retry_exhausted");
  });

  await t.test("enqueue failures preserve the operational commit and fail closed on an older revision", async () => {
    const earlier = await newRun("success", "success", "success");
    const broken = await newRun();
    await db.exec(`ALTER TABLE homolog.analytics_history_jobs ADD CONSTRAINT synthetic_enqueue_failure
      CHECK (run_id <> '${broken}') NOT VALID`);
    await terminal(broken, "success");
    assert.equal(await value("SELECT status AS value FROM homolog.policy_sync_runs WHERE id = $1", [broken]), "success");
    assert.equal(await claim(), null);
    assert.equal((await read("gaps")).gaps.find(({ run_id }) => run_id === earlier).reason, "superseded");
    await db.exec("ALTER TABLE homolog.analytics_history_jobs DROP CONSTRAINT synthetic_enqueue_failure");
  });
});
