import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { originalEmissionInstant } from "../src/lib/excelsior/original-emission.ts";

export function validateManifest(manifest) {
  if (manifest?.version !== 1 || !Array.isArray(manifest.entries) || !manifest.entries.length) {
    throw new Error("Manifesto de emissão inválido.");
  }
  const seen = new Set();
  const entries = manifest.entries.map((entry) => {
    const { numero_apolice, numero_endosso, source } = entry;
    const data_emissao_original = originalEmissionInstant(entry.data_emissao_original);
    if (typeof numero_apolice !== "string" || !/^\d{24}000000$/.test(numero_apolice) ||
        numero_endosso !== "000000" || !data_emissao_original || seen.has(numero_apolice) ||
        !["api-dual", "legacy-and-api"].includes(source)) {
      throw new Error("Chave original, data ou proveniência inválida no manifesto.");
    }
    seen.add(numero_apolice);
    return { numero_apolice, numero_endosso, data_emissao_original, source };
  }).sort((a, b) => a.numero_apolice.localeCompare(b.numero_apolice));
  const fingerprint = createHash("sha256").update(JSON.stringify(entries)).digest("hex");
  const batch = manifest.batch ?? fingerprint.slice(0, 32).replace(
    /^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5",
  );
  if (typeof batch !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(batch)) {
    throw new Error("Identificador de lote inválido.");
  }
  return { batch, fingerprint, entries };
}

export function isolatedConnection(value) {
  let url;
  try { url = new URL(value); } catch { /* reported below without the input */ }
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) ||
      url.hostname !== "127.0.0.1" || !url.port || url.search || url.hash ||
      !url.username || !/^\/[a-zA-Z0-9_]+$/.test(url.pathname)) {
    throw new Error("Use um PostgreSQL descartável com host 127.0.0.1 e porta explícita.");
  }
  return {
    host: "127.0.0.1", port: Number(url.port), database: url.pathname.slice(1),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    ssl: false, connectionTimeoutMillis: 10_000,
  };
}

export async function runBackfill(client, manifest, mode) {
  if (!["dry-run", "apply", "rollback"].includes(mode)) throw new Error("Modo inválido.");
  await client.query(mode === "dry-run" ? "BEGIN READ ONLY" : "BEGIN");
  try {
    const check = await client.query("SELECT inet_server_addr() = '127.0.0.1'::inet AS loopback");
    if (check.rows[0]?.loopback !== true) throw new Error("Servidor fora do loopback.");
    const counts = {};
    for (const entry of manifest.entries) {
      const number = entry.numero_apolice;
      const instant = entry.data_emissao_original;
      const result = mode === "dry-run"
        ? await client.query(`
          SELECT CASE WHEN e.data_emissao_original IS NULL THEN 'eligible'
                      WHEN e.data_emissao_original = $2::timestamptz THEN 'confirmed'
                      ELSE 'conflict' END AS outcome
          FROM homolog.policies p JOIN homolog.endorsements e ON e.policy_id = p.id
          WHERE p.numero_apolice = $1 AND e.numero_apolice = p.numero_apolice
            AND e.numero_endosso = '000000'
        `, [number, instant])
        : await client.query(
          "SELECT homolog.reconcile_original_emission($1, $2, $3, $4::timestamptz[]) AS outcome",
          [number, manifest.batch, mode, mode === "apply" ? [instant] : []],
        );
      const outcome = result.rows[0]?.outcome ?? "missing";
      counts[outcome] = (counts[outcome] ?? 0) + 1;
    }
    await client.query("COMMIT");
    return { mode, schema: "homolog", ...counts };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const [, , path, mode = "dry-run", ...extra] = process.argv;
  if (!path || extra.length) throw new Error("Informe manifesto e modo dry-run, apply ou rollback.");
  if (mode !== "dry-run" && process.env.ANALYTICS_BACKFILL_LOCAL_WRITE !== "1") {
    throw new Error("Habilite a escrita somente no ensaio descartável.");
  }
  const manifest = validateManifest(JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")));
  const config = isolatedConnection(process.env.ANALYTICS_BACKFILL_DB_URL);
  const driver = process.env.ANALYTICS_BACKFILL_PG_DRIVER;
  const clientModule = await import(driver ? pathToFileURL(resolve(driver)).href : "pg");
  const client = new clientModule.default.Client(config);
  try {
    await client.connect();
    const result = await runBackfill(client, manifest, mode);
    console.log(JSON.stringify({ batch: manifest.batch, fingerprint: manifest.fingerprint, ...result }));
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await main(); }
  catch {
    console.error("Backfill interrompido. Confira o manifesto, o modo e o destino PostgreSQL local.");
    process.exitCode = 1;
  }
}
