import assert from "node:assert/strict";
import test from "node:test";
import * as motor from "../src/lib/excelsior/motor-sync.core.ts";
const { normalizeEmissionDocument } = motor;
import * as issuance from "../src/lib/excelsior/original-emission.ts";

const policy = "123456789012345678901234000000";
const first = "2026-04-01T01:15:12.123456Z";
const equivalent = "2026-03-31T22:15:12.123456-03:00";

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
