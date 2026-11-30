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
import { ANALYTICS_MODULES, ANALYTICS_TABS } from "../src/lib/analytics/module-config.ts";
import { parseAnalyticsPeriods, panelRange } from "../src/lib/analytics/period-preferences.ts";
import { countChartLayout } from "../src/lib/analytics/chart-presentation.ts";
import {
  defaultComparisonChart,
  snapshotComparisonScopes,
} from "../src/lib/analytics/comparison-views.ts";

test("DP-22 preserva a seleção vazia e normaliza as oito combinações", () => {
  assert.deepEqual(resolveContractStates("portfolioStatus"), CONTRACT_STATES);
  assert.deepEqual(resolveContractStates("ageDistribution"), ["ATIVA"]);
  assert.deepEqual(resolveContractStates("coveragePremium"), ["ATIVA"]);
  for (let mask = 0; mask < 8; mask += 1) {
    const expected = CONTRACT_STATES.filter((_, index) => mask & (1 << index));
    assert.deepEqual(resolveContractStates("portfolioStatus", [...expected].reverse()), expected);
    const buckets = scopePortfolioStatus(
      { activePolicies: 5, suspendedPolicies: 3, cancelledPolicies: 1, totalPolicies: 9 },
      expected,
    );
    assert.equal(
      buckets.totalPolicies,
      (mask & 1 ? 5 : 0) + (mask & 2 ? 3 : 0) + (mask & 4 ? 1 : 0),
    );
  }
  assert.deepEqual(
    resolveContractStates("ageDistribution", ["CANCELADA", "CANCELADA", "desconhecida"]),
    ["CANCELADA"],
  );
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
    parseStoredContractStates(
      "portfolioStatus",
      saved.get(contractScopeStorageKey("operadora-a", "portfolioStatus")),
    ),
    [],
  );
  assert.deepEqual(
    parseStoredContractStates(
      "ageDistribution",
      saved.get(contractScopeStorageKey("operadora-a", "ageDistribution")),
    ),
    ["SUSPENSA", "CANCELADA"],
  );
  assert.deepEqual(
    parseStoredContractStates(
      "portfolioStatus",
      saved.get(contractScopeStorageKey("operadora-b", "portfolioStatus")),
    ),
    CONTRACT_STATES,
  );
  assert.deepEqual(parseStoredContractStates("coveragePremium", "{"), ["ATIVA"]);
  assert.notEqual(
    contractScopeStorageKey("operadora-a", "portfolioStatus", "comparison-draft"),
    contractScopeStorageKey("operadora-a", "portfolioStatus"),
  );
});

test("a configuração central distingue posição, janela de eventos e período de repasse", () => {
  assert.deepEqual(
    ANALYTICS_TABS.map(({ id }) => id),
    ["overview", "financial", "portfolio", "operational"],
  );
  assert.equal(ANALYTICS_MODULES.portfolioStatus.contract, "all");
  assert.equal(ANALYTICS_MODULES.ageDistribution.period, null);
  assert.equal(ANALYTICS_MODULES.recurrence.period, "auditMonth");
  assert.equal(ANALYTICS_MODULES.repasse.contract, null);
  assert.equal(ANALYTICS_MODULES.repasse.period, "settlement");
});

test("DP-22 salva o escopo efetivo na comparação e conserva seleção explícita vazia", () => {
  const user = "operadora-sintetica";
  const states = new Map([
    [contractScopeStorageKey(user, "beneficiaries", "comparison-draft"), '["SUSPENSA"]'],
    [contractScopeStorageKey(user, "ageDistribution", "comparison-draft"), '["SUSPENSA"]'],
    [contractScopeStorageKey(user, "portfolioStatus"), "[]"],
  ]);
  const charts = [
    defaultComparisonChart("beneficiaries"),
    { ...defaultComparisonChart("ageDistribution"), contractStates: [] },
    defaultComparisonChart("portfolioStatus"),
    defaultComparisonChart("repasse"),
  ];
  const saved = snapshotComparisonScopes(charts, user, (key) => states.get(key) ?? null);

  assert.deepEqual(saved.map((chart) => chart.contractStates), [
    ["SUSPENSA"],
    [],
    CONTRACT_STATES,
    undefined,
  ]);
  assert.equal(saved[3], charts[3]);
  assert.equal(charts[0].contractStates, undefined);
  assert.deepEqual(snapshotComparisonScopes(charts, user)[0].contractStates, ["ATIVA"]);
  assert.deepEqual(
    snapshotComparisonScopes(charts, user, () => {
      throw new Error("Armazenamento indisponível");
    })[0].contractStates,
    ["ATIVA"],
  );
});

test("preferências distinguem período herdado, período próprio e todo o período explícito", () => {
  const periods = parseAnalyticsPeriods(
    JSON.stringify({
      global: { preset: "3m", from: null, to: null },
      local: {
        coveragePremium: { preset: "all", from: null, to: null },
        corrections: { preset: "custom", from: "2026-02-30", to: null },
        portfolioStatus: { preset: "6m", from: null, to: null },
      },
      auditMonth: "2026-11",
    }),
  );
  assert.equal(panelRange(periods, "coveragePremium").preset, "all");
  assert.equal(panelRange(periods, "issuances").preset, "3m");
  assert.equal(panelRange(periods, "corrections").preset, "3m");
  assert.equal(periods.local.portfolioStatus, undefined);
  assert.equal(periods.auditMonth, "2026-11");
  assert.equal(parseAnalyticsPeriods("{").global.preset, "all");
});

test("contagens pequenas usam paradas inteiras e um tamanho proporcional ao conteúdo", () => {
  const single = countChartLayout([1]);
  assert.deepEqual(single.ticks, [0, 1]);
  assert.deepEqual(single.domain, [0, 1]);
  assert.ok(single.height < countChartLayout([10, 12, 5, 7, 4]).height);
  assert.ok(single.maxBarSize <= 40);
  assert.deepEqual(countChartLayout([0]).ticks, [0, 1]);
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
