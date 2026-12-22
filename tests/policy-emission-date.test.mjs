import test from "node:test";
import assert from "node:assert/strict";
import { originalEmission, documentEmission, formatEmission } from "../src/lib/policies/emission-date.ts";

const original = { numero_endosso: "000000", data_emissao_original: "2026-12-21T17:59:58.774604Z", data_emissao_documento: null };
const later = { numero_endosso: "000001", data_emissao_original: null, data_emissao_documento: "2026-12-23T01:00:00Z" };

test("a emissão da apólice é a original, mesmo com endosso posterior", () => {
  assert.equal(originalEmission([later, original]), original.data_emissao_original);
  assert.equal(originalEmission([later]), null);
  assert.equal(documentEmission(original), original.data_emissao_original);
  assert.equal(documentEmission(later), later.data_emissao_documento);
  assert.equal(documentEmission({ ...later, data_emissao_documento: null }), null);
});

test("exibe a emissão em Recife, inclusive na virada UTC", () => {
  assert.match(formatEmission(original.data_emissao_original), /21\/12\/2026.*14:59/);
  assert.match(formatEmission(later.data_emissao_documento), /22\/12\/2026.*22:00/);
  assert.equal(formatEmission("2026-12-21"), "21/12/2026");
  assert.equal(formatEmission(null), "—");
});
