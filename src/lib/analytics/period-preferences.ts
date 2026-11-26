import { DEFAULT_RANGE, PRESET_LABELS, type DateRangeState } from "./date-filter.ts";
import { ANALYTICS_CHART_IDS, supportsPeriodOverride, type RangeModule } from "./module-config.ts";

export interface AnalyticsPeriods {
  global: DateRangeState;
  local: Partial<Record<RangeModule, DateRangeState>>;
  auditMonth?: string;
}

export function isAnalyticsMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function isCivilDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

function parseRange(value: unknown): DateRangeState | undefined {
  if (!value || typeof value !== "object" || !("preset" in value)) return undefined;
  const preset = value.preset;
  if (typeof preset !== "string" || !Object.hasOwn(PRESET_LABELS, preset)) return undefined;
  if (preset !== "custom")
    return { preset: preset as DateRangeState["preset"], from: null, to: null };
  const from = "from" in value ? value.from : null;
  const to = "to" in value ? value.to : null;
  if ((from !== null && !isCivilDate(from)) || (to !== null && !isCivilDate(to))) return undefined;
  return { preset, from, to };
}

export function parseAnalyticsPeriods(raw: string | null): AnalyticsPeriods {
  const baseline: AnalyticsPeriods = { global: DEFAULT_RANGE, local: {} };
  try {
    const stored: unknown = JSON.parse(raw ?? "null");
    if (!stored || typeof stored !== "object") return baseline;
    const global = "global" in stored ? parseRange(stored.global) : undefined;
    const byPanel =
      "local" in stored && stored.local && typeof stored.local === "object"
        ? (stored.local as Record<string, unknown>)
        : {};
    const local: AnalyticsPeriods["local"] = {};
    for (const id of ANALYTICS_CHART_IDS) {
      if (!supportsPeriodOverride(id)) continue;
      const range = parseRange(byPanel[id]);
      if (range) local[id] = range;
    }
    const auditMonth =
      "auditMonth" in stored && isAnalyticsMonth(stored.auditMonth) ? stored.auditMonth : undefined;
    return { global: global ?? DEFAULT_RANGE, local, auditMonth };
  } catch {
    return baseline;
  }
}

export function panelRange(periods: AnalyticsPeriods, id: RangeModule): DateRangeState {
  return periods.local[id] ?? periods.global;
}
