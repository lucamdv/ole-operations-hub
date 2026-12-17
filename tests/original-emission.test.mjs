import assert from "node:assert/strict";
import test from "node:test";
import * as motor from "../src/lib/excelsior/motor-sync.core.ts";
const { normalizeEmissionDocument } = motor;
import * as issuance from "../src/lib/excelsior/original-emission.ts";
import { EXCELSIOR_API_ORIGIN, resolveExcelsiorApiOrigin } from "../src/lib/excelsior/api-origin.ts";

const policy = "123456789012345678901234000000";
const first = "2026-04-01T01:15:12.123456Z";
const equivalent = "2026-03-31T22:15:12.123456-03:00";

test("the official origin is the default and replaces retired configuration in either variable", () => {
  const retired = "https://servicos-excelsior-prod.azure-api.net";
  assert.equal(EXCELSIOR_API_ORIGIN, "https://api.sistemaexcelsior.com.br");
  assert.equal(resolveExcelsiorApiOrigin(undefined, undefined), EXCELSIOR_API_ORIGIN);
  assert.equal(resolveExcelsiorApiOrigin(retired, undefined), EXCELSIOR_API_ORIGIN);
  assert.equal(resolveExcelsiorApiOrigin(" ", retired), EXCELSIOR_API_ORIGIN);
  assert.equal(resolveExcelsiorApiOrigin("https://preview.example.test/", retired), "https://preview.example.test");
  assert.throws(() => resolveExcelsiorApiOrigin("http://preview.example.test", undefined), /origem HTTPS/);
  assert.throws(() => resolveExcelsiorApiOrigin("https://user:secret@preview.example.test/", undefined), /origem HTTPS/);
});

test("each endorsement envelope preserves its own timestamp and proposal", () => {
  for (const [index, type] of ["A", "B", "C", "D"].entries()) {
    const sequence = String(index + 1).padStart(6, "0");
    const document = policy.slice(0, -6) + sequence;
    const date = `2026-04-0${index + 2}T01:15:12.12345${index}Z`;
    const proposta = { [`endosso_${type}`]: { numero_documento_seguradora: document,
      data_emissao: date, [`proposta_endosso_${type}`]: { proposta: { datas: { assinatura: first } } } } };
    const raw = { endosso: { numero_apolice: policy, numero_endosso: sequence, proposta } };
    const row = normalizeEmissionDocument(raw, policy, document, first);
    assert.equal(row.proposta, proposta);
    assert.deepEqual(row.data_emissao_documento, [date]);
    assert.equal(row.data_emissao_original, undefined);
    assert.deepEqual(issuance.callbackDocumentEmissionDates(sequence, row), [date]);
  }
});

test("document recovery rejects a different document and lifecycle date substitutes", () => {
  const document = policy.slice(0, -6) + "000004";
  assert.equal(motor.recoverDocumentEmissionObservation({ endosso: {
    numero_apolice: policy, numero_endosso: "000003", data_emissao: first,
  } }, policy, document), null);
  assert.equal(motor.recoverDocumentEmissionObservation({ endosso: {
    numero_apolice: policy, numero_endosso: "000004", proposta: { datas: { assinatura: first } },
  } }, policy, document), null);
  assert.equal(motor.recoverDocumentEmissionObservation({ endosso: {
    numero_apolice: policy, numero_endosso: "000004", numero_documento: document, data_emissao: first,
    proposta: { endosso_C: { numero_documento: policy.slice(0, -6) + "000005", data_emissao: equivalent } },
  } }, policy, document), null);
  assert.deepEqual(issuance.callbackDocumentEmissionDates("000000", { data_emissao_documento: [first] }), []);
});

test("original carries the envelope instant separately, with microseconds", () => {
  const proposta = { itens: [] };
  const row = normalizeEmissionDocument({ apolice: { data_emissao: equivalent, proposta } }, policy, policy, equivalent);
  assert.deepEqual(row.data_emissao_original, [first]);
  assert.equal(row.proposta, proposta);
});

test("disagreement retains both observations and never substitutes an endorsement timestamp", () => {
  const data = { apolice: { data_emissao: equivalent, proposta: {} } };
  const next = "2026-04-01T01:15:12.123457Z";
  assert.deepEqual(normalizeEmissionDocument(data, policy, policy, next).data_emissao_original, [first, next]);
  assert.equal(normalizeEmissionDocument(data, policy, policy.slice(0, -1) + "1", next).data_emissao_original, undefined);
});

test("calendar-invalid and timezone-free inputs never get inferred", () => {
  const data = { apolice: { data_emissao: "2026-02-30T01:15:12-03:00", proposta: {} } };
  assert.equal(normalizeEmissionDocument(data, policy, policy, "2026-04-01").data_emissao_original, undefined);
});

test("legacy and direct callback observations are validated only for originals", () => {
  assert.deepEqual(issuance.callbackOriginalEmissionDates("000000", {
    data_emissao_original: [equivalent, first],
  }), [first]);
  assert.deepEqual(issuance.callbackOriginalEmissionDates("000000", {
    proposta: { data_emissao: first, datas: { assinatura: "2026-01-01" } },
  }, { data_emissao: equivalent }), [first]);
  assert.deepEqual(issuance.callbackOriginalEmissionDates("000001", {
    data_emissao_original: [first],
  }, { data_emissao: equivalent }), []);
  assert.deepEqual(issuance.callbackOriginalEmissionDates("000000", {
    proposta: { datas: { assinatura: first } },
  }), []);
});

test("original date recovery requires both live observations and carries only key and dates", () => {
  assert.deepEqual(motor.recoverOriginalEmissionObservation({ apolice: { data_emissao: equivalent, proposta: { itens: [] } } }, policy, first), {
    numero_apolice: policy, data_emissao_original: [first],
  });
  assert.equal(motor.recoverOriginalEmissionObservation({ apolice: { proposta: {} } }, policy, first), null);
  assert.equal(motor.recoverOriginalEmissionObservation({ endosso: { data_emissao: first } }, policy, first), null);
});

test("backfill accepts only an isolated loopback, and validates unique original keys", async () => {
  const backfill = await import("../scripts/backfill-original-emission.mjs");
  const source = { numero_apolice: policy, numero_endosso: "000000", data_emissao_original: first, source: "api-dual" };
  const manifest = { version: 1, entries: [source] };
  assert.equal(backfill.validateManifest(manifest).entries[0].data_emissao_original, first);
  assert.throws(() => backfill.validateManifest({ version: 1, entries: [source, source] }));
  assert.throws(() => backfill.validateManifest({ version: 1, entries: [{ ...source, numero_endosso: "000001" }] }));
  assert.throws(() => backfill.isolatedConnection("postgresql://x@db.example.com:5432/postgres"));
  assert.throws(() => backfill.isolatedConnection("postgresql://x@127.0.0.1:5432/postgres?host=example.com"));
  assert.equal(backfill.isolatedConnection("postgresql://x@127.0.0.1:55422/postgres").host, "127.0.0.1");
});

test("production target requires an explicit project, public schema and independent manifest fingerprint", async () => {
  const { productionTarget, validateManifest } = await import("../scripts/backfill-original-emission.mjs");
  const entries = [{ numero_apolice: policy, numero_endosso: "000000", data_emissao_original: first, source: "api-dual" }];
  const manifest = validateManifest({ version: 1, entries });
  const project = "abcdefghijklmnopqrst";
  const env = {
    ANALYTICS_BACKFILL_PROJECT_REF: project,
    ANALYTICS_BACKFILL_SCHEMA: "public",
    ANALYTICS_BACKFILL_MANIFEST_FINGERPRINT: manifest.fingerprint,
  };
  assert.equal(productionTarget(manifest, "dry-run", env).project, project);
  assert.throws(() => productionTarget(manifest, "dry-run", { ...env, ANALYTICS_BACKFILL_PROJECT_REF: "wrong" }), /projeto/);
  assert.throws(() => productionTarget(manifest, "dry-run", { ...env, ANALYTICS_BACKFILL_SCHEMA: "homolog" }), /schema/);
  assert.throws(() => productionTarget(manifest, "dry-run", { ...env, ANALYTICS_BACKFILL_MANIFEST_FINGERPRINT: "0".repeat(64) }), /impressão digital/);
  assert.throws(() => validateManifest({ version: 1, entries, fingerprint: "0".repeat(64) }), /impressão digital/);
  const otherBatch = validateManifest({ version: 1, entries, batch: "00000000-0000-4000-8000-000000000000" });
  assert.throws(() => productionTarget(otherBatch, "dry-run", env), /lote/);
});

test("production writes require authorization specific to the operation, target and reviewed snapshot", async () => {
  const { productionTarget, validateManifest } = await import("../scripts/backfill-original-emission.mjs");
  const manifest = validateManifest({ version: 1, entries: [
    { numero_apolice: policy, numero_endosso: "000000", data_emissao_original: first, source: "api-dual" },
  ] });
  const project = "abcdefghijklmnopqrst";
  const snapshot = "f".repeat(64);
  const env = {
    ANALYTICS_BACKFILL_PROJECT_REF: project,
    ANALYTICS_BACKFILL_SCHEMA: "public",
    ANALYTICS_BACKFILL_MANIFEST_FINGERPRINT: manifest.fingerprint,
  };
  const authorization = [project, "public", manifest.batch, manifest.fingerprint].join(":");
  assert.throws(() => productionTarget(manifest, "apply", env), /dry-run/);
  const reviewed = { ...env, ANALYTICS_BACKFILL_DRY_RUN_FINGERPRINT: snapshot };
  assert.throws(() => productionTarget(manifest, "apply", reviewed), /autorização/);
  assert.equal(productionTarget(manifest, "apply", {
    ...reviewed, ANALYTICS_BACKFILL_AUTHORIZATION: `apply:${authorization}:${snapshot}`,
  }).dryRunFingerprint, snapshot);
  assert.throws(() => productionTarget(manifest, "rollback", {
    ...reviewed, ANALYTICS_BACKFILL_AUTHORIZATION: `apply:${authorization}:${snapshot}`,
  }), /autorização/);
  assert.equal(productionTarget(manifest, "rollback", {
    ...env, ANALYTICS_BACKFILL_AUTHORIZATION: `rollback:${authorization}`,
  }).schema, "public");
});

test("production connection requires verified TLS to the exact direct project endpoint", async () => {
  const { productionConnection } = await import("../scripts/backfill-original-emission.mjs");
  const project = "abcdefghijklmnopqrst";
  const host = `db.${project}.supabase.co`;
  const ca = "synthetic-ca";
  const direct = `postgresql://executor:password@${host}:5432/postgres`;
  const config = productionConnection(direct, project, ca);
  assert.equal(config.host, host);
  assert.deepEqual(config.ssl, { ca, rejectUnauthorized: true, servername: host });
  for (const invalid of [
    "postgresql://executor:password@127.0.0.1:5432/postgres",
    direct.replace("abcdefghijklmnopqrst", "bcdefghijklmnopqrstu"),
    direct.replace("5432", "6543"),
    direct.replace("/postgres", "/anotherdb"),
    direct + "?sslmode=disable",
    direct + "#fragment",
  ]) assert.throws(() => productionConnection(invalid, project, ca), /destino/);
  assert.throws(() => productionConnection(direct, project), /certificado/);
});
