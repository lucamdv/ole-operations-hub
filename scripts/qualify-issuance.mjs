import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { validateManifest } from "./backfill-original-emission.mjs";

const digest = text => createHash("sha256").update(text).digest("hex");
const files = [
  ["20261128090000_analytics_original_issuance.sql", "98e1b21388f92eadeb6997a9e3805bf8eefdd3ade8dfa9d7f1c85d652b93fff5"],
  ["20261217120000_analytics_endorsement_issuance.sql", "2d4dda748a249f0770ac422860d8e8c87507e7b83fb31d999cd94e52e342d2d3"],
];

async function prepareDDL(directory) {
  for (const [name, expected] of files) {
    const sql = (await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
    assert.equal(digest(sql), expected, `Migration divergente: ${name}`);
    const marker = "ARRAY['public', 'homolog']";
    assert.equal(sql.split(marker).length, 2);
    for (const schema of ["public", "homolog"]) {
      const single = sql.replace(marker, `ARRAY['${schema}']`);
      const artifact = `${name.slice(0, -4)}_${schema}_only.sql`;
      await writeFile(resolve(directory, artifact), single, { flag: "wx" });
      console.log(`${digest(single)}  ${artifact}`);
    }
  }
}

function documentFingerprints(rows, isOriginal) {
  const values = new Map();
  for (const { numero_apolice, numero_endosso, date } of rows) {
    const key = `${numero_apolice}|${numero_endosso}`;
    assert.ok(/^\d{24}000000$/.test(numero_apolice) && /^\d{6}$/.test(numero_endosso) &&
      isOriginal === (numero_endosso === "000000") && !values.has(key), "Chave documental inválida ou duplicada");
    assert.ok(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(date) &&
      new Date(date).toISOString().slice(0, 19) === date.slice(0, 19), "Instante documental inválido");
    values.set(key, date);
  }
  assert.ok(values.size > 0, "Cobertura vazia");
  const keys = [...values.keys()].sort();
  return {
    count: keys.length,
    identity_sha256: digest(keys.join("\n")),
    persisted_dates_sha256: digest(keys.map(key => `${key}|${values.get(key)}`).join("\n")),
  };
}

async function expectedCoverage(originalPath, endorsementPath) {
  const originalBytes = await readFile(originalPath);
  const original = JSON.parse(originalBytes);
  const validated = validateManifest(original);
  assert.equal(validated.fingerprint, original.fingerprint, "Fingerprint canônico divergente");
  const endorsementBytes = await readFile(endorsementPath);
  const endorsement = JSON.parse(endorsementBytes);
  const output = {
    original_file_sha256: digest(originalBytes),
    original_canonical_fingerprint: validated.fingerprint,
    endorsement_file_sha256: digest(endorsementBytes),
    original: documentFingerprints(validated.entries.map(row => ({ ...row, date: row.data_emissao_original })), true),
    endorsement: documentFingerprints(endorsement.rows.map(row => {
      assert.equal(row.data_emissao_documento?.length, 1, "Cobertura de endosso ausente ou ambígua");
      return { ...row, date: row.data_emissao_documento[0] };
    }), false),
  };
  console.log(JSON.stringify(output, null, 2));
}

const [mode, first, second] = process.argv.slice(2);
try {
  if (mode === "ddl" && first && !second) await prepareDDL(first);
  else if (mode === "coverage" && first && second) await expectedCoverage(first, second);
  else throw new Error("Use qualify-issuance.mjs ddl <diretório> ou coverage <manifesto original> <evidência de endossos>.");
} catch (error) {
  console.error(error instanceof assert.AssertionError ? error.message.split("\n")[0] : (error.code ?? "Falha na qualificação"));
  process.exitCode = 1;
}
