import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTRACT_STATES,
  contractScopeStorageKey,
  contractStateOf,
  parseStoredContractStates,
  resolveContractStates,
  scopePortfolioStatus,
} from "../src/lib/analytics/contract-scope.ts";
import { derivePortfolioAnalytics } from "../src/lib/analytics/dashboard-core.ts";

test("DP-22 preserva a seleção vazia e normaliza as oito combinações", () => {
  assert.deepEqual(resolveContractStates(), ["ATIVA"]);
  for (let mask = 0; mask < 8; mask += 1) {
    const expected = CONTRACT_STATES.filter((_, index) => mask & (1 << index));
    assert.deepEqual(resolveContractStates([...expected].reverse()), expected);
    const buckets = scopePortfolioStatus(
      { activePolicies: 5, suspendedPolicies: 3, cancelledPolicies: 1, totalPolicies: 9 },
      expected,
    );
    assert.equal(
      buckets.totalPolicies,
      (mask & 1 ? 5 : 0) + (mask & 2 ? 3 : 0) + (mask & 4 ? 1 : 0),
    );
  }
  assert.deepEqual(resolveContractStates(["CANCELADA", "CANCELADA", "desconhecida"]), [
    "CANCELADA",
  ]);
});

test("inadimplência não muda por si só a situação contratual", () => {
  for (const status of ["PAGA", "ABERTA", "ATRASADA", "INADIMPLENTE"]) {
    assert.equal(contractStateOf(status), "ATIVA");
  }
  assert.equal(contractStateOf("SUSPENSA"), "SUSPENSA");
  assert.equal(contractStateOf("CANCELADA"), "CANCELADA");
});

test("DP-22 lê os últimos filtros por usuário e painel, inclusive seleção vazia", () => {
  const saved = new Map([
    [contractScopeStorageKey("operadora-a", "portfolioStatus"), "[]"],
    [contractScopeStorageKey("operadora-a", "ageDistribution"), '["SUSPENSA","CANCELADA"]'],
  ]);
  assert.deepEqual(
    parseStoredContractStates(saved.get(contractScopeStorageKey("operadora-a", "portfolioStatus"))),
    [],
  );
  assert.deepEqual(
    parseStoredContractStates(saved.get(contractScopeStorageKey("operadora-a", "ageDistribution"))),
    ["SUSPENSA", "CANCELADA"],
  );
  assert.deepEqual(
    parseStoredContractStates(saved.get(contractScopeStorageKey("operadora-b", "portfolioStatus"))),
    ["ATIVA"],
  );
  assert.deepEqual(parseStoredContractStates("{"), ["ATIVA"]);
  assert.notEqual(
    contractScopeStorageKey("operadora-a", "portfolioStatus", "comparison-draft"),
    contractScopeStorageKey("operadora-a", "portfolioStatus"),
  );
});

test("prêmio contratado tem partições independentes e mantém a projeção ativa legada", () => {
  const input = CONTRACT_STATES.map((state, index) => ({
    numeroApolice: `policy-${index}`,
    state,
    birthDate: null,
    issuanceMonth: "2026-01",
    coverages: [
      {
        code: "LIFE",
        name: "Vida",
        components: [{ nature: "PREMIO", type: "DIRETO", valueUsd: 100 + index }],
      },
    ],
  }));
  const analytics = derivePortfolioAnalytics(input, "2026-11-25");
  assert.deepEqual(analytics.coveragePremiums, analytics.coveragePremiumsByState.ATIVA);
  for (const [index, state] of CONTRACT_STATES.entries()) {
    assert.equal(analytics.coveragePremiumsByState[state][0].premiumUsd, 100 + index);
    assert.equal(analytics.coveragePremiumsByState[state][0].policies, 1);
  }
});
