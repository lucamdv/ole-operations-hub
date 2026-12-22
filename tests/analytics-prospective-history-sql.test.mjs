import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";

const pgliteModule = process.env.ENV_PGLITE_MODULE;
const migrations = new URL("../supabase/migrations/", import.meta.url);

test("productive history migration ships with the operational trigger disabled", async () => {
  const names = await readdir(migrations);
  const production = names.find((name) => name.endsWith("_analytics_prospective_history_production.sql"));
  assert.ok(production);
  assert.match(await readFile(new URL(production, migrations), "utf8"),
    /ALTER TABLE public\.policy_sync_runs DISABLE TRIGGER analytics_enqueue_history_after_run/);
});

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
  const protectedCatalogFingerprint = async () => {
    const catalog = (await db.query(`
      SELECT c.relname, to_jsonb(c.relacl) AS acl, c.relrowsecurity AS rls,
        (SELECT jsonb_agg(pg_get_indexdef(x.indexrelid) ORDER BY x.indexrelid)
          FROM pg_index x WHERE x.indrelid = c.oid) AS indexes,
        (SELECT jsonb_agg(pg_get_constraintdef(x.oid) ORDER BY x.oid)
          FROM pg_constraint x WHERE x.conrelid = c.oid) AS constraints,
        (SELECT jsonb_agg(to_jsonb(x) - 'oid' ORDER BY x.polname)
          FROM pg_policy x WHERE x.polrelid = c.oid) AS policies,
        (SELECT jsonb_agg(jsonb_build_array(tgenabled, pg_get_triggerdef(x.oid)) ORDER BY x.tgname)
          FROM pg_trigger x WHERE x.tgrelid = c.oid AND x.tgname <> 'analytics_enqueue_history_after_run') AS triggers
        FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
          AND (c.relname NOT LIKE 'analytics_%' AND c.relname <> 'original_emission_observations')
        ORDER BY c.relname`)).rows;
    return createHash("sha256").update(JSON.stringify(catalog)).digest("hex");
  };
  let checkedProductionMigration = false;
  for (const name of migrationNames) {
    const isProductionHistory = name.endsWith("_analytics_prospective_history_production.sql");
    const protectedBefore = isProductionHistory ? await protectedCatalogFingerprint() : null;
    await db.exec(await readFile(new URL(name, migrations), "utf8"));
    if (isProductionHistory) {
      assert.equal(await protectedCatalogFingerprint(), protectedBefore);
      checkedProductionMigration = true;
    }
  }
  assert.ok(checkedProductionMigration, "Production preparation migration is included in the sequence");
  const protectedBeforeActivation = await protectedCatalogFingerprint();

  const value = async (query, args) => (await db.query(query, args)).rows[0].value;
  const read = (section = "all") => value("SELECT homolog.analytics_read_history($1) AS value", [section]);
  const claim = () => value("SELECT homolog.analytics_claim_history() AS value");
  const fail = (lease) => value("SELECT homolog.analytics_fail_history($1, $2) AS value", [lease.runId, lease.leaseToken]);
  const finish = (lease, position, events = [], forecast = null, nextForecast = null) => value(
    "SELECT homolog.analytics_finish_history($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb) AS value",
    [lease.runId, lease.leaseToken, JSON.stringify(position), JSON.stringify(events),
      forecast && JSON.stringify(forecast), nextForecast && JSON.stringify(nextForecast)],
  );
  let runOrder = 0;
  const newRun = (status = "running", emissions = "running", billing = "running") => value(
    `INSERT INTO homolog.policy_sync_runs (created_at, status, emissoes_status, cobrancas_status)
     VALUES ('2025-10-01T12:00:00Z'::timestamptz + $4::integer * interval '1 second', $1, $2, $3)
     RETURNING id AS value`, [status, emissions, billing, ++runOrder],
  );
  const terminal = (run, status, emissions = "success", billing = "success") => db.query(
    `UPDATE homolog.policy_sync_runs SET status = $2, emissoes_status = $3, cobrancas_status = $4,
       finished_at = clock_timestamp() WHERE id = $1`, [run, status, emissions, billing],
  );
  // Move the disposable terminal transition and observation together for day-boundary tests.
  const observeAt = (lease, time) => db.query(
    "UPDATE homolog.analytics_history_jobs SET observed_at = $2, terminal_at = $2 WHERE lease_token = $1", [lease.leaseToken, time],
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

  await t.test("production is read only until the database owner activates the outbox", async () => {
    assert.equal(await value(`SELECT tgenabled AS value FROM pg_trigger
      WHERE tgrelid = 'public.policy_sync_runs'::regclass AND tgname = 'analytics_enqueue_history_after_run'`), "D");
    await db.exec("SET ROLE service_role");
    assert.deepEqual(await value("SELECT public.analytics_read_history() AS value"),
      { positions: [], forecasts: [], events: [], gaps: [] });
    assert.equal(await value("SELECT public.analytics_claim_history() AS value"), null);
    await assert.rejects(db.exec("ALTER TABLE public.policy_sync_runs ENABLE TRIGGER analytics_enqueue_history_after_run"), /must be owner/i);
    await db.exec("RESET ROLE");
  });

  await t.test("production rehearses owner activation, certification, failure isolation and pause", async () => {
    const enable = await readFile(new URL("../supabase/operations/analytics_prospective_history_enable.sql", import.meta.url), "utf8");
    const pause = await readFile(new URL("../supabase/operations/analytics_prospective_history_pause.sql", import.meta.url), "utf8");
    const privateSchema = "analytics_history_private";
    const privateJobs = `${privateSchema}.analytics_history_jobs`;
    const productionClaim = () => value("SELECT public.analytics_claim_history() AS value");
    const productionRead = () => value("SELECT public.analytics_read_history() AS value");
    const productionRun = (status = "success") => value(`
      INSERT INTO public.policy_sync_runs (created_at,status,emissoes_status,cobrancas_status)
      VALUES ('2025-10-01T12:00:00Z'::timestamptz + $2::integer * interval '1 second', $1, $1, $1)
      RETURNING id AS value`, [status, ++runOrder]);
    const productionFinish = (lease, day, events = [], opening = null, next = null) => value(
      "SELECT public.analytics_finish_history($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb) AS value",
      [lease.runId, lease.leaseToken, JSON.stringify(position(day)), JSON.stringify(events),
        opening && JSON.stringify(opening), next && JSON.stringify(next)],
    );
    const setTimes = (lease, observedAt, terminalAt = observedAt) => db.query(`
      UPDATE ${privateJobs} SET observed_at = $2, terminal_at = $3 WHERE lease_token = $1`,
      [lease.leaseToken, observedAt, terminalAt]);

    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal(await value("SELECT has_schema_privilege($1, $2, 'USAGE') AS value", [role, privateSchema]), false);
      const grants = await value(`SELECT count(*)::int AS value FROM pg_proc p
        WHERE pronamespace = 'public'::regnamespace AND proname IN (
          'analytics_claim_history', 'analytics_finish_history', 'analytics_fail_history', 'analytics_read_history'
        ) AND has_function_privilege($1, p.oid, 'EXECUTE')`, [role]);
      assert.equal(grants, role === "service_role" ? 4 : 0);
    }
    const protectedTables = (await db.query(`SELECT c.relrowsecurity,
      has_table_privilege('service_role', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS granted
      FROM pg_class c WHERE c.relnamespace = $1::regnamespace AND c.relkind = 'r'`, [privateSchema])).rows;
    assert.equal(protectedTables.length, 4);
    assert.ok(protectedTables.every(({ relrowsecurity, granted }) => relrowsecurity && !granted));
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      await assert.rejects(productionRead(), /permission denied/i);
      await db.exec("RESET ROLE");
    }

    await productionRun();
    assert.equal(await value(`SELECT count(*)::int AS value FROM ${privateJobs}`), 0);
    const running = await productionRun("running");
    await assert.rejects(db.exec(enable), /wait for the current operational sync/i);
    await db.exec("ROLLBACK");
    await db.query("UPDATE public.policy_sync_runs SET status = 'cancelled' WHERE id = $1", [running]);
    await db.exec(enable);
    await db.exec(enable);

    await db.exec("BEGIN");
    await productionRun();
    assert.equal(await value(`SELECT count(*)::int AS value FROM ${privateJobs}`), 1);
    await db.exec("ROLLBACK");
    assert.equal(await value(`SELECT count(*)::int AS value FROM ${privateJobs}`), 0);

    const policy = await value(`INSERT INTO public.policies (numero_apolice, proposta)
      VALUES ('ISOLATED-PRODUCTION', '{"fixture":"synthetic","cpf":"00000000000"}') RETURNING id AS value`);
    const closeRun = await productionRun();
    await db.query("UPDATE public.policy_sync_runs SET status = 'success' WHERE id = $1", [closeRun]);
    await db.exec("SET ROLE service_role");
    const closeLease = await productionClaim();
    assert.equal(closeLease.runId, closeRun);
    assert.deepEqual(closeLease.policies.map(({ id }) => id), [policy]);
    assert.equal(await productionClaim(), null);
    await db.exec("RESET ROLE");
    assert.equal(await value(`SELECT count(*)::int AS value FROM ${privateJobs}`), 1);
    await setTimes(closeLease, "2025-11-01T02:59:59Z");
    const initial = forecast("2025-11-01", "2025-10-31", 500);
    initial.population = Array.from({ length: 500 }, (_, index) => ({
      key: `billing:ISOLATED-PRODUCTION:000000:${index + 1}`, dueDate: "2025-11-01", date: "2025-11-01", usdCents: 1,
      raw: "excluded fixture field",
    }));
    const events = Array.from({ length: 100 }, (_, index) => {
      const evidence = createHash("sha256").update(String(index)).digest("hex");
      return { policy_id: index === 0 ? policy : `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        subject: `v1:${evidence}`, state: "ATIVA", evidence_key: evidence, cpf: "00000000000" };
    });
    await db.exec("SET ROLE service_role");
    assert.equal(await productionFinish(closeLease, "2025-10-31", events, null, initial), "captured");
    assert.equal(await productionFinish(closeLease, "2025-10-31", events, null, initial), "stale");
    await db.exec("RESET ROLE");

    await productionRun();
    const secondClose = await productionClaim();
    await setTimes(secondClose, "2025-11-01T02:59:59.950Z");
    assert.equal(await productionFinish(secondClose, "2025-10-31", events, null, forecast("2025-11-01", "2025-10-31")), "captured");
    const frozen = await productionRead();
    assert.equal(frozen.positions.length, 1);
    assert.equal(frozen.events.length, 100);
    assert.equal(frozen.forecasts[0].run_id, closeRun);
    assert.equal(frozen.forecasts[0].population.length, 500);
    assert.equal(frozen.forecasts[0].basis, "prior_close");
    assert.ok(!frozen.events.some((event) => "cpf" in event));
    assert.ok(!frozen.forecasts[0].population.some((member) => "raw" in member));
    await assert.rejects(db.exec(`TRUNCATE ${privateSchema}.analytics_prospective_events`), /immutable/i);

    await productionRun();
    const holdover = await productionClaim();
    await setTimes(holdover, "2025-12-01T02:59:59Z", "2025-11-30T02:59:59Z");
    assert.equal(await productionFinish(holdover, "2025-11-30", [], null, forecast("2025-12-01", "2025-11-30")), "captured");
    await productionRun();
    const afterMidnight = await productionClaim();
    await setTimes(afterMidnight, "2025-12-01T03:00:01Z", "2025-12-01T02:59:59Z");
    assert.equal(await productionFinish(afterMidnight, "2025-12-01", [], forecast("2025-12-01", "2025-12-01")), "captured");
    assert.deepEqual((await productionRead()).forecasts.map(({ month, basis }) => [month, basis]),
      [["2025-11-01", "prior_close"], ["2025-12-01", "opening"]]);

    const broken = await productionRun("running");
    await db.exec(`ALTER TABLE ${privateJobs} ADD CONSTRAINT synthetic_production_enqueue_failure
      CHECK (run_id <> '${broken}') NOT VALID`);
    await db.query(`UPDATE public.policy_sync_runs SET status = 'success',
      emissoes_status = 'success', cobrancas_status = 'success' WHERE id = $1`, [broken]);
    assert.equal(await value("SELECT status AS value FROM public.policy_sync_runs WHERE id = $1", [broken]), "success");
    assert.equal(await productionClaim(), null);
    await db.exec(`ALTER TABLE ${privateJobs} DROP CONSTRAINT synthetic_production_enqueue_failure`);

    await productionRun();
    const leaseAtPause = await productionClaim();
    await db.exec(pause);
    await db.exec(pause);
    assert.equal(await productionClaim(), null);
    assert.equal(await productionFinish(leaseAtPause, "2025-12-01"), "stale");
    assert.equal((await productionRead()).gaps.at(-1).reason, "capture_paused");
    assert.deepEqual((await productionRead()).events, frozen.events);
    assert.equal(await protectedCatalogFingerprint(), protectedBeforeActivation);

    const footprint = (await db.query(`SELECT relname, pg_total_relation_size(oid)::int AS bytes
      FROM pg_class WHERE relnamespace = $1::regnamespace AND relkind = 'r' ORDER BY relname`, [privateSchema])).rows;
    assert.ok(footprint.every(({ bytes }) => bytes > 0));
    t.diagnostic(`Production fixture storage through pause, PostgreSQL heap + indexes + TOAST: ${JSON.stringify(footprint)}`);
  });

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


test("monthly cut uses Fortaleza midnight, prior versions and immutable retries", {
  skip: !pgliteModule && !process.env.ENV_REQUIRE_DATABASE_TESTS,
}, async (t) => {
  const { PGlite } = await import(pathToFileURL(pgliteModule).href);
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema cron;
    create function cron.schedule(text,text,text) returns int language sql as 'select 1';
    create table public.policy_sync_runs(id uuid, finished_at timestamptz, status text, emissoes_status text, cobrancas_status text, created_at timestamptz);
    create table public.policy_sync_changes(entity_type text, action text, created_at timestamptz, numero_apolice text, before_data jsonb);
    create table public.policies(numero_apolice text, proposta jsonb, created_at timestamptz, updated_at timestamptz);
    create table public.endorsements(numero_apolice text, numero_endosso text, proposta jsonb, created_at timestamptz);
    create table public.policy_billing(id uuid, numero_apolice text, created_at timestamptz, updated_at timestamptz, status_pagamento text);
    insert into policy_sync_runs values(gen_random_uuid(),'2024-02-29 18:00Z','success','success','success');
    insert into policies values('p','{"partes":"secret"}','2024-02-28','2024-02-28');
    insert into endorsements values('p','000000','{}','2024-03-01 02:59Z'),('p','000001','{}','2024-03-01 03:00Z');
    insert into policy_billing values(gen_random_uuid(),'p','2024-02-23','2024-03-05','Total');
  `);
  const sql = await readFile(new URL("20261222174848_receipt_month_end.sql", migrations), "utf8");
  await db.exec(sql);
  const close = (day) => db.query("select receipt_closing.capture($1::date) result", [day]);
  await assert.rejects(close("2024-02-28"));
  await assert.rejects(close("2099-12-31"));
  await assert.rejects(close("2024-02-29"));
  await db.exec(`insert into policy_sync_changes select 'parcela','atualizado','2024-03-05','p',
    jsonb_build_object('id',id,'numero_apolice','p','numero_endosso','000000','status_pagamento','Aberta','updated_at','2024-02-25')
    from policy_billing`);
  await db.exec(`insert into policy_sync_changes values('parcela','atualizado','2024-03-04','p',
    '{"created_at":"2024-02-03","id":"deleted"}')`);
  await assert.rejects(close("2024-02-29"), /Missing historical installment/);
  await db.exec("delete from policy_sync_changes where before_data->>'id'='deleted'");
  assert.equal((await close("2024-02-29")).rows[0].result, true);
  assert.equal((await close("2024-02-29")).rows[0].result, false);
  const result = (await db.query("select * from receipt_closing.cuts")).rows[0];
  assert.equal(result.documents.length, 1);
  assert.equal(result.billing[0].status_pagamento, "Aberta");
  assert.doesNotMatch(JSON.stringify(result), /secret/);
  await db.exec(await readFile(new URL("20261222181158_freeze_receipt_estimates.sql", migrations), "utf8"));
  const freeze = (amount, total = amount) => db.query(
    "select public.freeze_receipt_estimate('2024-02-29', $1, $2, $3::jsonb) ok",
    [total, total, JSON.stringify([{ key: "renewal:p:2024-03-20:monthly", date: "2024-03-20",
      dueDate: "2024-03-20", usdCents: amount }])],
  );
  await db.exec("set role service_role");
  await assert.rejects(freeze(100, 200));
  assert.equal((await freeze(100)).rows[0].ok, true);
  assert.equal((await freeze(300)).rows[0].ok, false);
  assert.deepEqual((await db.query("select public.receipt_month_ends() pending")).rows[0].pending, []);
  const [saved] = (await db.query("select public.frozen_receipt_estimates() saved")).rows[0].saved;
  assert.equal(saved.usdCents, 100);
  assert.equal(saved.month, "2024-03");
  assert.equal(saved.population[0].usdCents, 100);
  await assert.rejects(db.query("delete from receipt_closing.estimates"));
  await db.exec("set role authenticated");
  await assert.rejects(freeze(100));
  await assert.rejects(db.query("select public.frozen_receipt_estimates()"));
  await assert.rejects(db.query("select public.receipt_month_ends()"));
  await assert.rejects(db.query("select * from receipt_closing.cuts"));
});
