import assert from "node:assert/strict";
import test from "node:test";
import { readApprovedPredecessors } from "../src/lib/analytics/approved-replacements.ts";
import { resolveOperationalScope } from "../src/lib/environment/scope.ts";

const policy = "111111111111111111111111000000";
const approved = [{ policyNumber: policy, predecessorNumber: "000001", successorNumber: "000005" }];
const key = `${policy.slice(0, -6)}:000005`;
const config = {
  ANALYTICS_APPROVED_REPLACEMENTS_PRODUCTION: JSON.stringify(approved),
  ANALYTICS_APPROVED_REPLACEMENTS_PREVIEW: JSON.stringify([
    { ...approved[0], predecessorNumber: "000002" },
  ]),
  ANALYTICS_APPROVED_REPLACEMENTS_DEVELOPMENT: JSON.stringify([
    { ...approved[0], predecessorNumber: "000003" },
  ]),
};
const context = (vercelEnvironment, webhookMode) =>
  resolveOperationalScope({ vercelEnvironment, webhookMode, source: "manual" });

test("relacionamentos aprovados são selecionados pelo contexto operacional do servidor", () => {
  assert.equal(readApprovedPredecessors(config, context("production")).get(key), "000001");
  assert.equal(readApprovedPredecessors(config, context("preview")).get(key), "000002");
  assert.equal(readApprovedPredecessors(config, context("development")).get(key), "000003");
});

test("ambiente sem configuração própria e contexto produtivo em teste falham fechados", () => {
  assert.equal(readApprovedPredecessors(config, context("production", "test")).size, 0);
  assert.equal(
    readApprovedPredecessors(
      {
        ANALYTICS_APPROVED_REPLACEMENTS_PRODUCTION:
          config.ANALYTICS_APPROVED_REPLACEMENTS_PRODUCTION,
      },
      context("preview"),
    ).size,
    0,
  );
});

test("configuração aprovada preserva o C específico para revisão de ordem documental", () => {
  const cancellationNumber = "000006";
  const env = {
    ANALYTICS_APPROVED_REPLACEMENTS_DEVELOPMENT: JSON.stringify([{ ...approved[0], cancellationNumber }]),
  };
  assert.deepEqual(readApprovedPredecessors(env, context("development")).get(key), {
    predecessorNumber: "000001",
    cancellationNumber,
  });
});

test("JSON inválido, elo invertido ou sucessora duplicada invalidam a configuração inteira", () => {
  for (const text of [
    "{",
    JSON.stringify([...approved, ...approved]),
    JSON.stringify([{ ...approved[0], predecessorNumber: "000006" }]),
    JSON.stringify([{ ...approved[0], cancellationNumber: "000001" }]),
    JSON.stringify([{ ...approved[0], cancellationNumber: "000005" }]),
  ]) {
    assert.equal(
      readApprovedPredecessors(
        { ANALYTICS_APPROVED_REPLACEMENTS_DEVELOPMENT: text },
        context("development"),
      ).size,
      0,
    );
  }
});
