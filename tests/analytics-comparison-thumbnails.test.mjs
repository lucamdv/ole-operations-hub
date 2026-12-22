import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { buildPaymentTimeSeries } from "../src/lib/analytics/payment-time.ts";
import { ANALYTICS_CHART_IDS } from "../src/lib/analytics/module-config.ts";

const hooks = registerHooks({
  load(url, context, next) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (url.endsWith(".tsx"))
      return {
        format: "module",
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
        }).outputText,
        shortCircuit: true,
      };
    return next(url, context);
  },
});
let Component;
try {
  ({ ComparisonChartThumbnail: Component } =
    await import("../src/components/analytics/comparison-chart-thumbnail.tsx"));
} finally {
  hooks.deregister();
}

const base = {
  issuancesByMonth: [],
  correctionsByPolicy: [],
  financialHealth: { referenceDate: "2026-10-31" },
  documentaryCollection: { points: [] },
  repasseByMonth: [],
  portfolioStatus: { activePolicies: 0, cancelledPolicies: 0, suspendedPolicies: 0 },
  policyAges: [],
  beneficiaryRelationsByState: Object.fromEntries(
    ["ATIVA", "SUSPENSA", "CANCELADA"].map((state) => [
      state,
      {
        eligiblePolicies: 0,
        policiesWithBeneficiaries: 0,
        identifiedBeneficiaries: 0,
        beneficiaries: {},
        policies: {},
      },
    ]),
  ),
  coveragePremiumsByState: { ATIVA: [], SUSPENSA: [], CANCELADA: [] },
};

const render = (id, aggregates = {}, props = {}) =>
  renderToStaticMarkup(
    createElement(Component, {
      id,
      aggregates: { ...base, ...aggregates },
      recurrence: null,
      ...props,
    }),
  );

test("cada módulo do catálogo tem miniatura sem controles ou elementos focáveis", () => {
  assert.equal(ANALYTICS_CHART_IDS.length, 20);
  for (const id of ANALYTICS_CHART_IDS) {
    const html = render(id);
    assert.match(html, new RegExp(`data-thumbnail="${id}"`));
    assert.doesNotMatch(html, /<(?:a|button|input|select|textarea|summary)\b|tabindex="/i);
  }
});

test("a miniatura do Repasse usa a pilha e a linha a partir da série carregada", () => {
  const html = render("repasse", {
    repasseByMonth: [
      {
        carregamentoExcelsior: 8_333.33,
        premioDireto: 100,
        pisCofins: 15,
        excelsiorLiquido: 8_448.33,
      },
      {
        carregamentoExcelsior: 8_333.33,
        premioDireto: 500,
        pisCofins: 50,
        excelsiorLiquido: 8_883.33,
      },
    ],
  });
  assert.match(html, /<rect[^>]*fill="var\(--warning\)"/);
  assert.match(html, /<path[^>]*stroke="url\(#[^"]+\)"/);
  assert.doesNotMatch(html, /Ilustrativa/);
});

test("a miniatura usa apenas o capital ativo publicado e mantém os estados sem informação neutros", () => {
  const html = render("geography", {
    geography: { cells: { 23: { 1: { insured: 10 } }, 35: { 4: { insured: 20 } } } },
  });
  assert.match(html, /data-geo-code="23"[^>]*fill="var\(--geo-fill-5\)"/);
  assert.match(html, /data-geo-code="35"[^>]*fill="var\(--geo-fill-0\)"/);
});

test("a taxa sem consulta em cache exibe estrutura ilustrativa sem valores inventados", () => {
  assert.match(render("inconsistencyRate"), /Prévia ilustrativa/i);
  const html = render(
    "inconsistencyRate",
    {},
    {
      rateAudit: {
        total: {
          ratePercent: 25,
          audited: 4,
          inconsistent: 1,
          validRuns: 1,
          findingsPerAudit: 0.5,
        },
        periods: [{ period: "2026-10", ratePercent: 25 }],
      },
    },
  );
  assert.match(html, /25%/);
  assert.doesNotMatch(html, /Prévia ilustrativa/i);
});

test("a previsão mantém as três séries acumuladas em degraus e suas cores", () => {
  const html = render("cashForecast", {
    receiptComparison: [
      {
        month: "2026-10",
        curve: [
          { initialUsdCents: 9_000, revisedUsdCents: 8_000, realizedUsdCents: 5_000 },
          { initialUsdCents: 9_000, revisedUsdCents: 8_750, realizedUsdCents: 8_100 },
        ],
      },
    ],
  });
  for (const color of ["muted-foreground", "primary", "chart-2"]) {
    assert.match(
      html,
      new RegExp(`<path[^>]*d="M[^"]+H[^"]+V[^"]+"[^>]*stroke="var\\(--${color}\\)"`),
    );
  }
});

test("a miniatura do TMP reaproveita a série disponível e preserva os intervalos sem observação", () => {
  const paymentTime = buildPaymentTimeSeries([
    { policyId: "fixture-a", cadence: "monthly", originalIssuance: "2026-04-05T13:00:00.000000Z",
      documentaryIssuance: null, settlement: "2026-04-06T13:00:00.000000Z",
      settlementDay: "2026-04-06", verified: true },
    { policyId: "fixture-b", cadence: "annual", originalIssuance: "2026-06-05T13:00:00.000000Z",
      documentaryIssuance: null, settlement: "2026-06-07T13:00:00.000000Z",
      settlementDay: "2026-06-07", verified: true },
  ], "2026-06-30");
  const html = render("paymentTime", { financialEvidence: { paymentTime } });
  assert.match(html, /1,5 dias/);
  assert.match(html, /Mediana/);
  const [path] = html.match(/<path[^>]*stroke="var\(--primary\)"[^>]*>/) ?? [];
  assert.match(path, /d="M[^"]+M/);
  assert.doesNotMatch(path, /d="[^"]+L/);
  assert.doesNotMatch(html, /Prévia ilustrativa/);
});


test("coorte inicia em contratos cobertos e distingue zero, pendência e futuro", () => {
  const paidCoverage = {
    asOf: "2026-04-15",
    buckets: [{
      date: "2026-01-01", frequency: "monthly", contracts: 4,
      paid: [4, 3, 0, 0], uncertain: [0, 0, 0, 1],
    }],
  };
  const html = render("cohorts", { financialEvidence: { paidCoverage } });
  assert.match(html, /<span>4<\/span><span>3<\/span><span>0<\/span><span>–<\/span><span><\/span>/);
});
