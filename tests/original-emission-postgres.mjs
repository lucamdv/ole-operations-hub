import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { runBackfill, validateManifest } from "../scripts/backfill-original-emission.mjs";

const { ANALYTICS_TEST_PG_BIN: bin, ANALYTICS_TEST_PG_DRIVER: driver } = process.env;
assert.ok(bin && driver, "Provide the local PostgreSQL binaries and pg driver.");
const { Client } = (await import(pathToFileURL(resolve(driver)).href)).default;
const exec = promisify(execFile);
const binary = name => resolve(bin, name + (process.platform === "win32" ? ".exe" : ""));
const root = resolve(process.env.ANALYTICS_TEST_PG_TMP ?? tmpdir());
const temp = await mkdtemp(join(root, "ole-original-date-"));
const data = join(temp, "data");
const port = await new Promise((done, fail) => {
  const probe = createServer().once("error", fail).listen(0, "127.0.0.1", () => {
    const address = probe.address().port;
    probe.close(() => done(address));
  });
});
const options = { windowsHide: true };
const connect = async (application_name) => {
  const client = new Client({ host: "127.0.0.1", port, user: "postgres", database: "postgres", application_name });
  await client.connect();
  return client;
};
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const policy = n => `123456789012345678${String(n).padStart(6, "0")}000000`;
const instant = "2026-04-01T01:15:12.123456Z";
const other = "2026-04-01T01:15:12.123457Z";
const applyEntry = n => ({ numero_apolice: policy(n), numero_endosso: "000000", data_emissao_original: instant, source: "api-dual" });
const observe = (connection, n, batch, dates) => connection.query(
  "SELECT homolog.reconcile_original_emission($1, $2, 'sync', $3::timestamptz[]) AS outcome",
  [policy(n), id(batch), dates],
).then(({ rows }) => rows[0].outcome);
let started = false;
let db;

try {
  await exec(binary("initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "--no-locale", "--no-sync", "-E", "UTF8"], options);
  const log = join(temp, "server.log");
  const runner = spawn(binary("pg_ctl"), ["-D", data, "-l", log, "-o", `-h 127.0.0.1 -p ${port}`, "-w", "start"], { ...options, stdio: "ignore" });
  const code = await new Promise((done, fail) => runner.once("error", fail).once("exit", done));
  assert.equal(code, 0, code ? await readFile(log, "utf8") : "started");
  started = true;
  db = await connect("original-date-tests");
  await db.query(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA homolog;
    GRANT USAGE ON SCHEMA homolog TO anon, authenticated, service_role;
    CREATE TABLE public.policies (id uuid PRIMARY KEY, numero_apolice text UNIQUE);
    CREATE TABLE public.endorsements (
      id uuid PRIMARY KEY, policy_id uuid REFERENCES public.policies, numero_apolice text,
      numero_endosso text, proposta jsonb, UNIQUE (policy_id,numero_endosso)
    );
    CREATE TABLE homolog.policies (LIKE public.policies INCLUDING ALL);
    CREATE TABLE homolog.endorsements (LIKE public.endorsements INCLUDING ALL);
    CREATE TABLE public.policy_billing (id uuid PRIMARY KEY);
    CREATE TABLE homolog.policy_billing (LIKE public.policy_billing INCLUDING ALL);
  `);
  const coverageSource = await readFile(new URL("../supabase/operations/analytics_issuance_coverage.sql", import.meta.url), "utf8");
  const readCoverage = async (scope) => {
    const sql = coverageSource.slice(coverageSource.indexOf("BEGIN ISOLATION LEVEL"))
      .replaceAll(':"target"', scope).replaceAll(":'target'", `'${scope}'`);
    const results = await db.query(sql);
    return results.find(result => result.command === "SELECT").rows[0].jsonb_build_object;
  };
  for (const scope of ["public", "homolog"]) {
    for (let n = 1; n <= 4; n++) {
      await db.query(`INSERT INTO ${scope}.policies VALUES ($1,$2)`, [id(n), policy(n)]);
      await db.query(`INSERT INTO ${scope}.endorsements VALUES ($1,$2,$3,'000000','{"itens":[]}')`, [id(n + 10), id(n), policy(n)]);
    }
  }
  await db.query("INSERT INTO homolog.endorsements VALUES ($1,$2,$3,'000001','{}')", [id(22), id(2), policy(2)]);
  const coverageBefore = await readCoverage("homolog");
  assert.equal(coverageBefore.counts.original.missing, 4);
  assert.equal(coverageBefore.counts["sem-tipo"].missing, 1);
  assert.equal(coverageBefore.catalogue.columns, null);
  const migration = await readFile(new URL("../supabase/migrations/20261128090000_analytics_original_issuance.sql", import.meta.url), "utf8");
  await db.query(migration);
  const get = n => db.query("SELECT to_char(data_emissao_original AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS date FROM homolog.endorsements WHERE id=$1", [id(n + 10)]).then(({ rows }) => rows[0].date);

  const manifest = validateManifest({ version: 1, entries: [applyEntry(1), applyEntry(2), applyEntry(9)] });
  assert.deepEqual(await runBackfill(db, manifest, "dry-run"), { mode: "dry-run", schema: "homolog", eligible: 2, missing: 1 });
  assert.equal(await get(1), null);
  assert.deepEqual(await runBackfill(db, manifest, "apply"), { mode: "apply", schema: "homolog", filled: 2, missing: 1 });
  assert.equal(await get(1), instant);
  assert.deepEqual(await runBackfill(db, manifest, "apply"), { mode: "apply", schema: "homolog", already_recorded: 2, missing: 1 });
  assert.equal(await observe(db, 1, 100, [other]), "conflict");
  assert.equal(await observe(db, 1, 101, []), "no_evidence");
  assert.equal(await observe(db, 2, 102, [instant]), "confirmed");
  assert.deepEqual(await runBackfill(db, manifest, "rollback"), { mode: "rollback", schema: "homolog", reverted: 1, preserved: 1, missing: 1 });
  assert.equal(await get(1), null);
  assert.equal(await get(2), instant);
  assert.equal(await observe(db, 3, 103, [instant, other]), "conflict");
  assert.equal(await get(3), null);
  await assert.rejects(db.query("UPDATE homolog.endorsements SET data_emissao_original=$1 WHERE numero_endosso='000001'", [instant]), { code: "23514" });

  for (const role of ["anon", "authenticated", "service_role"]) {
    const { rows } = await db.query(`
      SELECT has_table_privilege($1,'homolog.original_emission_observations','SELECT') AS read,
             has_function_privilege($1,'homolog.reconcile_original_emission(text,uuid,text,timestamptz[])','EXECUTE') AS call
    `, [role]);
    assert.deepEqual(rows[0], { read: false, call: role === "service_role" });
  }

  const lead = await connect("original-date-lead");
  const follower = await connect("original-date-follower");
  try {
    await lead.query("BEGIN");
    assert.equal(await observe(lead, 4, 104, [instant]), "filled");
    const pending = observe(follower, 4, 105, [other]);
    pending.catch(() => {});
    let locked = false;
    for (let attempt = 0; attempt < 100 && !locked; attempt++) {
      const { rows } = await db.query("SELECT 1 FROM pg_stat_activity WHERE application_name='original-date-follower' AND wait_event_type='Lock'");
      locked = rows.length === 1;
      if (!locked) await delay(20);
    }
    await lead.query("COMMIT");
    assert.equal(locked, true);
    assert.equal(await pending, "conflict");
    assert.equal(await get(4), instant);
  } finally {
    await Promise.all([lead.end(), follower.end()]);
  }
  assert.equal((await db.query("SELECT count(*) FROM public.endorsements WHERE data_emissao_original IS NOT NULL")).rows[0].count, "0");
  assert.equal((await db.query("SELECT count(*) FROM homolog.endorsements WHERE proposta = '{\"itens\":[]}'")).rows[0].count, "4");
  const publicFixture = { schema: "public", project: "abcdefghijklmnopqrst" };
  const publicManifest = validateManifest({ version: 1, entries: [applyEntry(1), applyEntry(2)] });
  const dry = await runBackfill(db, publicManifest, "dry-run", publicFixture);
  assert.equal(dry.eligible, 2);
  assert.match(dry.dryRunFingerprint, /^[a-f0-9]{64}$/);
  const writes = { ...publicFixture, dryRunFingerprint: dry.dryRunFingerprint };
  assert.equal((await runBackfill(db, publicManifest, "apply", writes)).filled, 2);
  await assert.rejects(runBackfill(db, publicManifest, "apply", writes), /mudou desde o dry-run/);
  const confirmed = await runBackfill(db, publicManifest, "dry-run", publicFixture);
  assert.equal(confirmed.confirmed, 2);
  assert.equal((await runBackfill(db, publicManifest, "apply", { ...publicFixture, dryRunFingerprint: confirmed.dryRunFingerprint })).already_recorded, 2);
  await db.query("SELECT public.reconcile_original_emission($1, $2, 'sync', $3::timestamptz[])", [policy(2), id(200), [instant]]);
  const undo = await runBackfill(db, publicManifest, "rollback", publicFixture);
  assert.equal(undo.reverted, 1);
  assert.equal(undo.preserved, 1);
  assert.equal(await get(1), null);
  assert.equal(await get(2), instant);

  const invalid = validateManifest({ version: 1, entries: [applyEntry(3), applyEntry(9)] });
  const invalidDry = await runBackfill(db, invalid, "dry-run", publicFixture);
  assert.equal(invalidDry.missing, 1);
  await assert.rejects(runBackfill(db, invalid, "apply", { ...publicFixture, dryRunFingerprint: invalidDry.dryRunFingerprint }), /Documento original ausente/);
  assert.equal((await db.query("SELECT count(*) FROM public.endorsements WHERE id=$1 AND data_emissao_original IS NOT NULL", [id(13)])).rows[0].count, "0");
  console.log("PASS PostgreSQL: migração espelhada, microssegundos, dry-run, idempotência, rollback, concorrência, grants e isolamento.");
  console.log("PASS executor produtivo em PostgreSQL descartável: fingerprint da posição, recusa de reprodução obsoleta, missing atômico, idempotência e rollback seletivo.");
  const endorsementMigration = await readFile(new URL("../supabase/migrations/20261217120000_analytics_endorsement_issuance.sql", import.meta.url), "utf8");
  await db.query(endorsementMigration);
  const observeEndorsement = (sequence, batch, dates) => db.query(
    "SELECT homolog.reconcile_endorsement_emission($1,$2,$3,$4::timestamptz[]) AS outcome",
    [policy(2), sequence, id(batch), dates],
  ).then(({ rows }) => rows[0].outcome);
  assert.equal(await observeEndorsement("000001", 501, [other, instant]), "conflict");
  assert.equal(await observeEndorsement("000001", 502, [other]), "filled");
  assert.equal(await observeEndorsement("000001", 502, [other]), "already_recorded");
  assert.equal(await observeEndorsement("000001", 503, [instant]), "conflict");
  assert.equal(await observeEndorsement("000002", 504, [instant]), "missing");
  await assert.rejects(observeEndorsement("000000", 505, [instant]), { code: "22023" });
  const endorsement = await db.query(`SELECT to_char(data_emissao_documento AT TIME ZONE 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS date, data_emissao_original, proposta FROM homolog.endorsements WHERE id=$1`, [id(22)]);
  assert.deepEqual(endorsement.rows[0], { date: other, data_emissao_original: null, proposta: {} });
  assert.equal(await get(2), instant);
  assert.equal((await db.query("SELECT count(*) FROM public.endorsements WHERE data_emissao_documento IS NOT NULL")).rows[0].count, "0");
  for (const role of ["anon", "authenticated", "service_role"]) {
    const { rows } = await db.query(`SELECT
      has_function_privilege($1,'homolog.reconcile_endorsement_emission(text,text,uuid,timestamptz[])','EXECUTE') AS single,
      has_function_privilege($1,'homolog.reconcile_endorsement_emissions(uuid,jsonb)','EXECUTE') AS batch`, [role]);
    assert.deepEqual(rows[0], { single: false, batch: role === "service_role" });
  }
  await db.query(`INSERT INTO homolog.endorsements (id, policy_id, numero_apolice, numero_endosso, proposta)
    SELECT gen_random_uuid(), $1, $2, lpad(n::text, 6, '0'), '{}' FROM generate_series(2, 421) AS n`, [id(2), policy(2)]);
  const documents = Array.from({ length: 420 }, (_, i) => ({
    policy: policy(2), sequence: String(i + 2).padStart(6, "0"), dates: [instant],
  }));
  const batch = async () => {
    await db.query("BEGIN; SET LOCAL ROLE service_role");
    try {
      const { rows } = await db.query("SELECT homolog.reconcile_endorsement_emissions($1,$2::jsonb) AS outcome", [id(506), JSON.stringify(documents)]);
      await db.query("COMMIT");
      return rows[0].outcome;
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  };
  assert.deepEqual(await batch(), { filled: 420, conflicted: 0, missing: 0 });
  assert.deepEqual(await batch(), { filled: 0, conflicted: 0, missing: 0 });
  const coverageAfter = await readCoverage("homolog");
  assert.equal(coverageAfter.counts["sem-tipo"].assigned, 421);
  assert.equal(coverageAfter.counts["sem-tipo"].missing, 0);
  assert.equal(coverageAfter.counts["sem-tipo"].wrong_column, 0);
  assert.equal(coverageAfter.fingerprints.original.identity_sha256, coverageBefore.fingerprints.original.identity_sha256);
  const dateRows = [`${policy(2)}|000001|${other}`, ...documents.map(row => `${row.policy}|${row.sequence}|${instant}`)];
  assert.equal(coverageAfter.fingerprints.endorsement.persisted_dates_sha256,
    createHash("sha256").update(dateRows.join("\n")).digest("hex"));
  assert.equal(coverageAfter.catalogue.rpc.reconcile_endorsement_emissions.service, true);
  assert.equal(coverageAfter.catalogue.rpc.reconcile_endorsement_emissions.authenticated, false);
  assert.equal((await readCoverage("public")).counts.original.wrong_column, 0);
  console.log("PASS datas dos endossos em PostgreSQL descartável: lote de 420, identidade, microssegundos, idempotência, conflito, ACL e preservação do original e da proposta.");
} finally {
  await db?.end();
  if (started) await exec(binary("pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"], options);
  assert.equal(dirname(temp), root);
  await rm(temp, { recursive: true, force: true, maxRetries: 3 });
}
