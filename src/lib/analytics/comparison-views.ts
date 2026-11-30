import {
  contractScopeStorageKey,
  parseStoredContractStates,
  resolveContractStates,
  type ContractScopedModule,
  type PortfolioState,
} from "./contract-scope.ts";
import { DEFAULT_RANGE, type DateRangeState } from "./date-filter.ts";
import { ANALYTICS_MODULES, type AnalyticsChartId } from "./module-config.ts";
import type { PaymentTimeOptions } from "./payment-time.ts";

export interface ComparisonChartState {
  id: AnalyticsChartId;
  instanceKey?: string;
  range: DateRangeState;
  zoom: number;
  contractStates?: PortfolioState[];
  paymentTimeOptions?: PaymentTimeOptions;
}

export interface SavedComparisonView {
  id: string;
  name: string;
  charts: ComparisonChartState[];
  updatedAt: string;
}

const STORAGE_KEY = "ole.analytics.comparison-views.v1";

export function defaultComparisonChart(id: AnalyticsChartId): ComparisonChartState {
  return { id, range: { ...DEFAULT_RANGE }, zoom: 100 };
}

export function snapshotComparisonScopes(
  charts: readonly ComparisonChartState[],
  userId: string,
  readDraft?: (key: string) => string | null,
): ComparisonChartState[] {
  return charts.map((chart) => {
    if (!ANALYTICS_MODULES[chart.id]?.contract) return chart;
    const module = chart.id as ContractScopedModule;
    if (Array.isArray(chart.contractStates)) {
      return { ...chart, contractStates: resolveContractStates(module, chart.contractStates) };
    }

    let stored: string | null = null;
    try {
      stored = readDraft?.(contractScopeStorageKey(userId, module, "comparison-draft")) ?? null;
    } catch {
      // An unavailable browser store leaves the module's default in effect.
    }
    return { ...chart, contractStates: parseStoredContractStates(module, stored) };
  });
}

export function readComparisonViews(): SavedComparisonView[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (view): view is SavedComparisonView =>
        !!view &&
        typeof view === "object" &&
        typeof (view as SavedComparisonView).id === "string" &&
        typeof (view as SavedComparisonView).name === "string" &&
        Array.isArray((view as SavedComparisonView).charts),
    );
  } catch {
    return [];
  }
}

function writeComparisonViews(views: SavedComparisonView[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(views));
  window.dispatchEvent(new CustomEvent("ole:analytics-comparison-views"));
}

export function saveComparisonView(
  name: string,
  charts: ComparisonChartState[],
  existingId?: string,
): SavedComparisonView {
  const views = readComparisonViews();
  const id = existingId ?? globalThis.crypto?.randomUUID?.() ?? `view-${Date.now()}`;
  const saved: SavedComparisonView = {
    id,
    name: name.trim() || "Visualização sem título",
    charts,
    updatedAt: new Date().toISOString(),
  };
  const next = [saved, ...views.filter((view) => view.id !== id)].slice(0, 30);
  writeComparisonViews(next);
  return saved;
}

export function deleteComparisonView(id: string) {
  writeComparisonViews(readComparisonViews().filter((view) => view.id !== id));
}

export function findComparisonView(id: string | null | undefined) {
  if (!id) return null;
  return readComparisonViews().find((view) => view.id === id) ?? null;
}
