import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAnalyticsLayout, reorderAnalyticsModules } from "../src/lib/analytics/layout-preferences.ts";
import { ANALYTICS_CHART_IDS } from "../src/lib/analytics/module-config.ts";
import { analyticsDataSignals } from "../src/lib/analytics/data-signals.ts";

test("layout recupera preferências antigas e inclui módulos recém-disponíveis uma única vez", () => {
  const result = normalizeAnalyticsLayout({ order: ["beneficiaries", "unknown", "beneficiaries"], hidden: ["ageDistribution", "ageDistribution", "other"] });
  assert.deepEqual(result.order, ["beneficiaries", ...normalizeAnalyticsLayout(null).order.filter((id) => id !== "beneficiaries")]);
  assert.deepEqual(result.hidden, ["ageDistribution"]);
  const defaults = normalizeAnalyticsLayout(null).order;
  assert.deepEqual([...defaults].sort(), [...ANALYTICS_CHART_IDS].sort());
  assert.deepEqual(defaults.slice(0, 4), ["cashForecast", "collection", "paymentTime", "delinquencyHistory"]);
  const oldOrder = ["ltv", "collection", "repasse", "cashForecast"];
  const upgraded = normalizeAnalyticsLayout({ order: oldOrder, hidden: ["repasse"] });
  assert.deepEqual(upgraded.order.slice(0, 5), ["ltv", "collection", "paymentTime", "repasse", "cashForecast"]);
  assert.deepEqual(upgraded.hidden, ["repasse"]);
  assert.equal(upgraded.order.filter((id) => id === "paymentTime").length, 1);
});

test("reordenação mantém as demais áreas e conserva escolhas de visibilidade", () => {
  const layout = normalizeAnalyticsLayout({ hidden: ["professions"] });
  const moved = reorderAnalyticsModules(layout, "geography", "ageDistribution");
  assert.equal(moved.order.indexOf("geography"), layout.order.indexOf("ageDistribution"));
  assert.deepEqual(moved.hidden, ["professions"]);
  assert.deepEqual(reorderAnalyticsModules(moved, "geography", "repasse"), moved);
  assert.deepEqual(reorderAnalyticsModules(moved, "geo-missing", "repasse"), moved);
});

test("insights distinguem ausências, valores parciais e lacunas que não têm mês atribuído", () => {
  assert.deepEqual(analyticsDataSignals(undefined), []);
  const signals = analyticsDataSignals({
    aging: { recoverableUsdCents: 250100, status: "partial" },
    receipts: { unallocated: 2, paymentIssues: 3 },
  });
  assert.deepEqual(signals, [
    { kind: "balance", usdCents: 250100, coverage: "partial" },
    { kind: "cash", unallocated: 2, paymentIssues: 3 },
  ]);
  assert.deepEqual(analyticsDataSignals({
    aging: { recoverableUsdCents: 250100, status: "unavailable" },
    receipts: { unallocated: 0, paymentIssues: 0 },
  }), []);
});
