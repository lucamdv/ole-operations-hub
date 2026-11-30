import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { originalEmissionInstant } from "../src/lib/excelsior/original-emission.ts";

class BackfillError extends Error {}

const projectRef = /^[a-z0-9]{20}$/;
const sha256 = /^[0-9a-f]{64}$/;
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const batchFrom = (fingerprint) => fingerprint.slice(0, 32).replace(
  /^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5",
);

function validateMode(mode) {
  if (!["dry-run", "apply", "rollback"].includes(mode)) throw new BackfillError("Modo inválido.");
}

export function validateManifest(manifest) {
  if (manifest?.version !== 1 || !Array.isArray(manifest.entries) || !manifest.entries.length) {
    throw new BackfillError("Manifesto de emissão inválido.");
  }
  const seen = new Set();
  const entries = manifest.entries.map((entry) => {
    if (!entry || typeof entry !== "object") throw new BackfillError("Entrada inválida no manifesto.");
    const { numero_apolice, numero_endosso, source } = entry;
    const data_emissao_original = originalEmissionInstant(entry.data_emissao_original);
    if (typeof numero_apolice !== "string" || !/^\d{24}000000$/.test(numero_apolice) ||
        numero_endosso !== "000000" || !data_emissao_original || seen.has(numero_apolice) ||
        !["api-dual", "legacy-and-api"].includes(source)) {
      throw new BackfillError("Chave original, data ou proveniência inválida no manifesto.");
    }
    seen.add(numero_apolice);
    return { numero_apolice, numero_endosso, data_emissao_original, source };
  }).sort((a, b) => a.numero_apolice.localeCompare(b.numero_apolice));
  const fingerprint = digest(entries);
  if (manifest.fingerprint !== undefined && manifest.fingerprint !== fingerprint) {
    throw new BackfillError("A impressão digital declarada no manifesto diverge do conteúdo.");
  }
  const batch = manifest.batch ?? batchFrom(fingerprint);
  if (typeof batch !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(batch)) {
    throw new BackfillError("Identificador de lote inválido.");
  }
  return { batch, fingerprint, entries };
}

function postgresUrl(value) {
  let url;
  try { url = new URL(value); } catch { /* reported below without the input */ }
  if (url && ["postgres:", "postgresql:"].includes(url.protocol) &&
      !url.search && !url.hash && url.username) return url;
}

export function isolatedConnection(value) {
  const url = postgresUrl(value);
  if (!url || url.hostname !== "127.0.0.1" || !url.port ||
      !/^\/[a-zA-Z0-9_]+$/.test(url.pathname)) {
    throw new BackfillError("Use um PostgreSQL descartável com host 127.0.0.1 e porta explícita.");
  }
  return {
    host: "127.0.0.1", port: Number(url.port), database: url.pathname.slice(1),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    ssl: false, connectionTimeoutMillis: 10_000,
  };
}

export function productionConnection(value, project, ca) {
  const url = postgresUrl(value);
  const host = `db.${project}.supabase.co`;
  if (!projectRef.test(project) || !url || url.hostname !== host ||
      (url.port && url.port !== "5432") || url.pathname !== "/postgres" || !url.password) {
    throw new BackfillError("Informe o destino direto do projeto Supabase confirmado na porta 5432.");
  }
  if (!ca?.trim()) throw new BackfillError("Informe o certificado CA do projeto Supabase confirmado.");
  return {
    host, port: 5432, database: "postgres", application_name: "original-emission-backfill",
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    ssl: { ca, rejectUnauthorized: true, servername: host }, connectionTimeoutMillis: 10_000,
  };
}

export function productionTarget(manifest, mode, env) {
  validateMode(mode);
  const {
    ANALYTICS_BACKFILL_PROJECT_REF: project,
    ANALYTICS_BACKFILL_SCHEMA: schema,
    ANALYTICS_BACKFILL_MANIFEST_FINGERPRINT: expected,
    ANALYTICS_BACKFILL_DRY_RUN_FINGERPRINT: dryRunFingerprint,
    ANALYTICS_BACKFILL_AUTHORIZATION: authorization,
  } = env;
  if (!projectRef.test(project)) throw new BackfillError("Confirme a referência explícita do projeto produtivo.");
  if (schema !== "public") throw new BackfillError("Confirme explicitamente o schema produtivo public.");
  if (!sha256.test(expected) || expected !== manifest.fingerprint) {
    throw new BackfillError("A impressão digital aprovada do manifesto não corresponde ao conteúdo.");
  }
  if (manifest.batch !== batchFrom(expected)) {
    throw new BackfillError("Em produção, use o lote derivado da impressão digital do manifesto.");
  }
  if (mode === "apply" && !sha256.test(dryRunFingerprint)) {
    throw new BackfillError("Informe a impressão digital do dry-run revisado.");
  }
  if (mode !== "dry-run") {
    const fields = [mode, project, schema, manifest.batch, expected];
    if (mode === "apply") fields.push(dryRunFingerprint);
    if (authorization !== fields.join(":")) {
      throw new BackfillError("Informe a autorização explícita da operação para este projeto, schema e lote.");
    }
  }
  return { project, schema, dryRunFingerprint };
}

async function readOriginal(client, schema, entry, lock = false) {
  const { rows } = await client.query(`
    SELECT e.id, e.data_emissao_original::text AS previous_date,
           CASE WHEN e.data_emissao_original IS NULL THEN 'eligible'
                WHEN e.data_emissao_original = $2::timestamptz THEN 'confirmed'
                ELSE 'conflict' END AS outcome
    FROM ${schema}.policies p JOIN ${schema}.endorsements e ON e.policy_id = p.id
    WHERE p.numero_apolice = $1 AND e.numero_apolice = p.numero_apolice
      AND e.numero_endosso = '000000'
    ${lock ? "FOR UPDATE OF e" : ""}
  `, [entry.numero_apolice, entry.data_emissao_original]);
  if (rows.length > 1) throw new BackfillError("Chave documental original ambígua. Revise o manifesto e a base.");
  return rows[0] ?? { outcome: "missing" };
}

async function prepareProductionBatch(client, manifest, mode, target) {
  const { project, schema, dryRunFingerprint } = target;
  await client.query("SET LOCAL search_path TO pg_catalog, pg_temp");
  await client.query("SET LOCAL TIME ZONE 'UTC'");
  await client.query("SET LOCAL DateStyle TO 'ISO, YMD'");
  await client.query("SET LOCAL statement_timeout = '15s'");
  await client.query("SET LOCAL lock_timeout = '5s'");
  await client.query("SET LOCAL idle_in_transaction_session_timeout = '15s'");
  const { rows: [objects] } = await client.query(`
    SELECT to_regclass($1) IS NOT NULL AND to_regprocedure($2) IS NOT NULL AS installed
  `, [`${schema}.original_emission_observations`, `${schema}.reconcile_original_emission(text,uuid,text,timestamptz[])`]);
  if (!objects?.installed) throw new BackfillError("Migration de emissão original ausente no schema confirmado.");

  if (mode !== "dry-run") {
    const { rows: [lock] } = await client.query(`
      SELECT pg_try_advisory_xact_lock(hashtext('original-emission-backfill'), hashtext($1)) AS acquired
    `, [schema]);
    if (!lock?.acquired) throw new BackfillError("Uma operação de backfill está em andamento neste schema.");
  }
  if (mode === "rollback") return {};

  const originals = [];
  for (const entry of manifest.entries) {
    originals.push(await readOriginal(client, schema, entry, mode === "apply"));
  }
  const snapshot = digest([project, schema, manifest.fingerprint, originals]);
  if (mode === "apply") {
    if (originals.some(({ outcome }) => outcome === "missing")) {
      throw new BackfillError("Documento original ausente. Nenhum preenchimento foi aplicado.");
    }
    if (snapshot !== dryRunFingerprint) {
      throw new BackfillError("A posição mudou desde o dry-run revisado. Gere e confira uma nova posição.");
    }
  }
  return { originals, snapshot };
}

export async function runBackfill(client, manifest, mode, target = { schema: "homolog" }) {
  validateMode(mode);
  const { schema, project } = target;
  if (schema !== "homolog" && schema !== "public") throw new BackfillError("Schema inválido.");
  const production = schema === "public";
  if (production && !projectRef.test(project)) throw new BackfillError("Projeto produtivo inválido.");
  const readOnly = mode === "dry-run";
  const isolation = production ? " ISOLATION LEVEL REPEATABLE READ" : "";
  await client.query(`BEGIN${isolation}${readOnly ? " READ ONLY" : ""}`);
  try {
    if (!production) {
      const check = await client.query("SELECT inet_server_addr() = '127.0.0.1'::inet AS loopback");
      if (check.rows[0]?.loopback !== true) throw new BackfillError("Servidor fora do loopback.");
    }
    const { originals, snapshot } = production
      ? await prepareProductionBatch(client, manifest, mode, target)
      : {};
    const counts = {};
    for (const [index, entry] of manifest.entries.entries()) {
      let outcome;
      if (readOnly) {
        outcome = (originals?.[index] ?? await readOriginal(client, schema, entry)).outcome;
      } else {
        const { rows } = await client.query(
          `SELECT ${schema}.reconcile_original_emission($1, $2, $3, $4::timestamptz[]) AS outcome`,
          [entry.numero_apolice, manifest.batch, mode, mode === "apply" ? [entry.data_emissao_original] : []],
        );
        outcome = rows[0].outcome;
      }
      counts[outcome] = (counts[outcome] ?? 0) + 1;
    }
    await client.query("COMMIT");
    return {
      mode, schema, ...counts,
      ...(production ? { project, entries: manifest.entries.length } : {}),
      ...(production && readOnly ? { dryRunFingerprint: snapshot } : {}),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => { /* original failure is reported */ });
    throw error;
  }
}

async function main() {
  const [, , path, mode = "dry-run", flag, ...extra] = process.argv;
  if (!path || (flag !== undefined && flag !== "--production") || extra.length) {
    throw new BackfillError("Informe manifesto e modo dry-run, apply ou rollback. O modo produtivo exige --production.");
  }
  validateMode(mode);
  const production = flag === "--production";
  if (!production && mode !== "dry-run" && process.env.ANALYTICS_BACKFILL_LOCAL_WRITE !== "1") {
    throw new BackfillError("Habilite a escrita somente no ensaio descartável.");
  }
  const manifest = validateManifest(JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")));
  const target = production ? productionTarget(manifest, mode, process.env) : undefined;
  const config = production
    ? productionConnection(process.env.ANALYTICS_BACKFILL_PRODUCTION_DB_URL, target.project,
      await readFile(process.env.ANALYTICS_BACKFILL_CA_FILE ?? "", "utf8").catch(() => undefined))
    : isolatedConnection(process.env.ANALYTICS_BACKFILL_DB_URL);
  const driver = process.env.ANALYTICS_BACKFILL_PG_DRIVER;
  const clientModule = await import(driver ? pathToFileURL(resolve(driver)).href : "pg");
  const client = new clientModule.default.Client(config);
  try {
    await client.connect();
    const result = await runBackfill(client, manifest, mode, target);
    console.log(JSON.stringify({ batch: manifest.batch, fingerprint: manifest.fingerprint, ...result }));
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await main(); }
  catch (error) {
    const reasons = {
      "40001": "A posição mudou durante a transação. Confira um novo dry-run antes de repetir.",
      "40P01": "O PostgreSQL interrompeu a transação por concorrência.",
      "55P03": "O bloqueio excedeu o tempo permitido. Revise a concorrência antes de repetir.",
      "57014": "O PostgreSQL interrompeu uma consulta. Confira a posição antes de repetir.",
    };
    const reason = error instanceof BackfillError ? error.message : reasons[error?.code];
    console.error(`Backfill interrompido. ${reason ?? "Confira o manifesto, o driver, o certificado e o destino PostgreSQL."}`);
    process.exitCode = 1;
  }
}
