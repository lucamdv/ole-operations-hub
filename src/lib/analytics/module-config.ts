export const ANALYTICS_TABS = [
  { id: "overview", label: "Visão Geral" },
  { id: "financial", label: "Financeiro" },
  { id: "portfolio", label: "Carteira" },
  { id: "operational", label: "Operacional" },
] as const;

export type AnalyticsTab = (typeof ANALYTICS_TABS)[number]["id"];
export type AnalyticsPeriod =
  | "issuance"
  | "coverageStart"
  | "correction"
  | "settlement"
  | "due"
  | "auditMonth"
  | "audit"
  | "position";

interface ModuleConfig {
  tab: Exclude<AnalyticsTab, "overview">;
  contract: "all" | "active" | null;
  period: AnalyticsPeriod | null;
  width: "half" | "full";
}

export const ANALYTICS_MODULES = {
  coveragePremium: { tab: "financial", contract: "active", period: "issuance", width: "half" },
  financialHealth: { tab: "financial", contract: null, period: null, width: "half" },
  ltv: { tab: "financial", contract: null, period: null, width: "half" },
  repasse: { tab: "financial", contract: null, period: "settlement", width: "full" },
  collection: { tab: "financial", contract: null, period: "due", width: "half" },
  paymentTime: { tab: "financial", contract: null, period: "settlement", width: "half" },
  collectionAging: { tab: "financial", contract: null, period: "due", width: "half" },
  cashForecast: { tab: "financial", contract: null, period: "settlement", width: "full" },
  delinquencyHistory: { tab: "financial", contract: null, period: "position", width: "half" },
  portfolioHistory: { tab: "portfolio", contract: null, period: "position", width: "half" },
  portfolioStatus: { tab: "portfolio", contract: "all", period: null, width: "full" },
  ageDistribution: { tab: "portfolio", contract: "active", period: null, width: "full" },
  professions: { tab: "portfolio", contract: "active", period: "coverageStart", width: "full" },
  beneficiaries: { tab: "portfolio", contract: "active", period: null, width: "full" },
  geography: { tab: "portfolio", contract: "active", period: null, width: "full" },
  retention: { tab: "portfolio", contract: null, period: null, width: "half" },
  cohorts: { tab: "portfolio", contract: null, period: "coverageStart", width: "half" },
  recurrence: { tab: "operational", contract: null, period: "auditMonth", width: "full" },
  inconsistencyRate: { tab: "operational", contract: null, period: "audit", width: "full" },
  corrections: { tab: "operational", contract: null, period: "correction", width: "half" },
  issuances: { tab: "operational", contract: null, period: "issuance", width: "half" },
} as const satisfies Record<string, ModuleConfig>;

export type AnalyticsChartId = keyof typeof ANALYTICS_MODULES;
export type ContractScopedModule = {
  [Id in AnalyticsChartId]: (typeof ANALYTICS_MODULES)[Id]["contract"] extends null ? never : Id;
}[AnalyticsChartId];
export type RangeModule = {
  [Id in AnalyticsChartId]: (typeof ANALYTICS_MODULES)[Id]["period"] extends Exclude<
    AnalyticsPeriod,
    "auditMonth"
  >
    ? Id
    : never;
}[AnalyticsChartId];

// Prior saved comparisons still resolve financialHealth. The active catalog counts the LTV module.
export const ANALYTICS_CHART_IDS = (Object.keys(ANALYTICS_MODULES) as AnalyticsChartId[])
  .filter(id => id !== "financialHealth");

export function supportsPeriodOverride(id: AnalyticsChartId): id is RangeModule {
  const period = ANALYTICS_MODULES[id].period;
  return period !== null && period !== "auditMonth";
}
