import assert from "node:assert/strict";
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
  `);
  for (const scope of ["public", "homolog"]) {
    for (let n = 1; n <= 4; n++) {
      await db.query(`INSERT INTO ${scope}.policies VALUES ($1,$2)`, [id(n), policy(n)]);
      await db.query(`INSERT INTO ${scope}.endorsements VALUES ($1,$2,$3,'000000','{"itens":[]}')`, [id(n + 10), id(n), policy(n)]);
    }
  }
  await db.query("INSERT INTO homolog.endorsements VALUES ($1,$2,$3,'000001','{}')", [id(22), id(2), policy(2)]);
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
} finally {
  await db?.end();
  if (started) await exec(binary("pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"], options);
  assert.equal(dirname(temp), root);
  await rm(temp, { recursive: true, force: true, maxRetries: 3 });
}
