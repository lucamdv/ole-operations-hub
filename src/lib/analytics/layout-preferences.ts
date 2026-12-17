import { ANALYTICS_CHART_IDS, ANALYTICS_MODULES, type AnalyticsChartId } from "./module-config.ts";

export interface AnalyticsLayout {
  order: AnalyticsChartId[];
  hidden: AnalyticsChartId[];
}

const known = new Set<string>(ANALYTICS_CHART_IDS);
const recommendedOrder = [
  "cashForecast", "collection", "paymentTime", "delinquencyHistory", "ltv", "repasse", "collectionAging", "coveragePremium",
  "portfolioHistory", "portfolioStatus", "retention", "geography", "cohorts", "ageDistribution", "professions", "beneficiaries",
  "inconsistencyRate", "recurrence", "issuances", "corrections",
] as const satisfies readonly AnalyticsChartId[];

function knownIds(value: unknown): AnalyticsChartId[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter(
    (id): id is AnalyticsChartId => typeof id === "string" && known.has(id),
  )));
}

export function normalizeAnalyticsLayout(value: unknown): AnalyticsLayout {
  const stored = value && typeof value === "object" ? (value as Partial<AnalyticsLayout>) : {};
  const preferred = knownIds(stored.order);
  const collectionIndex = preferred.indexOf("collection");
  if (collectionIndex !== -1 && !preferred.includes("paymentTime")) {
    preferred.splice(collectionIndex + 1, 0, "paymentTime");
  }
  return {
    order: [...preferred, ...recommendedOrder.filter((id) => !preferred.includes(id))],
    hidden: knownIds(stored.hidden),
  };
}

export function reorderAnalyticsModules(layout: AnalyticsLayout, id: AnalyticsChartId, anchor: AnalyticsChartId): AnalyticsLayout {
  const from = layout.order.indexOf(id);
  const to = layout.order.indexOf(anchor);
  if (from < 0 || to < 0 || from === to || ANALYTICS_MODULES[id].tab !== ANALYTICS_MODULES[anchor].tab) {
    return layout;
  }
  const order = [...layout.order];
  order.splice(from, 1);
  order.splice(to, 0, id);
  return { ...layout, order };
}
