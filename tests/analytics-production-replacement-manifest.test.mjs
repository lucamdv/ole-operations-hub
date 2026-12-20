import assert from "node:assert/strict";
import test from "node:test";
import { readApprovedPredecessors } from "../src/lib/analytics/approved-replacements.ts";
import {
  assertProductionReplacementManifest,
  replacementFingerprint,
} from "../src/lib/analytics/production-replacement-manifest.server.ts";

const key = "ANALYTICS_APPROVED_REPLACEMENTS_PRODUCTION";
const context = { environment: "production", scope: "production" };
const approved = [
  { policyNumber: "1234567", predecessorNumber: "000000", successorNumber: "000002" },
  { policyNumber: "1234567", predecessorNumber: "000002", successorNumber: "000005", cancellationNumber: "000004" },
];
const env = (rows) => ({ [key]: JSON.stringify(rows) });
const manifest = {
  count: approved.length,
  fingerprint: replacementFingerprint(readApprovedPredecessors(env(approved), context)),
};

test("o manifesto aceita os vínculos aprovados sem depender da ordem ou dos zeros de preenchimento", () => {
  const reordered = approved.toReversed().map((row) => ({
    ...row,
    predecessorNumber: String(Number(row.predecessorNumber)),
    successorNumber: String(Number(row.successorNumber)),
    ...(row.cancellationNumber ? { cancellationNumber: String(Number(row.cancellationNumber)) } : {}),
  }));
  assert.equal(assertProductionReplacementManifest(env(reordered), manifest).size, manifest.count);
});

test("a aprovação do build rejeita configuração ausente, JSON inválido, seleção incompleta e duplicidade", () => {
  for (const input of [{}, { [key]: "invalid" }, env([]), env(approved.slice(0, 1)), env([approved[0], approved[0]])]) {
    assert.throws(() => assertProductionReplacementManifest(input, manifest), /vínculos financeiros/i);
  }
});

test("a mesma quantidade de vínculos válidos não substitui a correspondência ao manifesto", () => {
  const wrongRelationship = [approved[0], { ...approved[1], cancellationNumber: "000003" }];
  assert.equal(readApprovedPredecessors(env(wrongRelationship), context).size, manifest.count);
  assert.throws(() => assertProductionReplacementManifest(env(wrongRelationship), manifest), /manifesto aprovado/i);
});
