import type { AnalyticsChartId, AnalyticsTab } from "./module-config.ts";

export type ComparisonCategory = "all" | "general" | Exclude<AnalyticsTab, "overview">;

// These existing panels provide the measures shown in Visão Geral.
const overviewPanels = new Set<string>([
  "portfolioStatus", "portfolioHistory", "cashForecast", "repasse",
] satisfies AnalyticsChartId[]);

const normalize = (value: string) => value.trim().normalize("NFD")
  .replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

export function filterComparisonCharts<T extends {
  id: string;
  title: string;
  description: string;
  category: string;
  categoryLabel: string;
  chartType: string;
}>(catalog: readonly T[], filters: { query: string; category: ComparisonCategory; chartType: string }) {
  const query = normalize(filters.query);
  return catalog.filter((chart) =>
    (filters.category === "all" || (filters.category === "general"
      ? overviewPanels.has(chart.id) : chart.category === filters.category)) &&
    (filters.chartType === "all" || chart.chartType === filters.chartType) &&
    (!query || normalize(`${chart.title} ${chart.description} ${chart.categoryLabel} ${chart.chartType}`).includes(query)),
  );
}
