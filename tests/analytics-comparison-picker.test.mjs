import assert from "node:assert/strict";
import test from "node:test";
import { filterComparisonCharts } from "../src/lib/analytics/comparison-picker.ts";

const catalog = [
  { id: "cashForecast", title: "Previsão e recebimentos", category: "financial", categoryLabel: "Financeiro", chartType: "Barras", description: "Caixa confirmado" },
  { id: "portfolioStatus", title: "Situação das apólices", category: "portfolio", categoryLabel: "Carteira", chartType: "Indicadores", description: "Estados contratuais" },
  { id: "recurrence", title: "Reincidências por tipo de erro", category: "operational", categoryLabel: "Operacional", chartType: "Lista", description: "Ocorrências no mês" },
];

test("Geral reúne gráficos existentes da visão executiva e mantém suas categorias", () => {
  const ids = (category) => filterComparisonCharts(catalog, { category, chartType: "all", query: "" }).map(({ id }) => id);
  assert.deepEqual(ids("general"), ["cashForecast", "portfolioStatus"]);
  assert.deepEqual(ids("all"), catalog.map(({ id }) => id));
  assert.deepEqual(ids("financial"), ["cashForecast"]);
  assert.deepEqual(ids("portfolio"), ["portfolioStatus"]);
  assert.deepEqual(ids("operational"), ["recurrence"]);
});

test("busca encontra títulos sem acentos e combina categoria e tipo", () => {
  assert.deepEqual(filterComparisonCharts(catalog, { category: "portfolio", chartType: "Indicadores", query: "  situacao das apolices  " }), [catalog[1]]);
  assert.deepEqual(filterComparisonCharts(catalog, { category: "operational", chartType: "all", query: "previsão" }), []);
  assert.deepEqual(filterComparisonCharts(catalog, { category: "all", chartType: "Lista", query: "mes" }), [catalog[2]]);
});
