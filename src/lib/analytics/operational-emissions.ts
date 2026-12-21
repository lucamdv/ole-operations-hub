import type { PortfolioState } from "./contract-scope.ts";
import { buildDynamicHistogram } from "./dashboard-core.ts";
import { monthWithinRange } from "./date-filter.ts";

type Bounds = { from: string | null; to: string | null };

export const ISSUANCE_CATEGORIES = {
  apolices: "Apólices",
  endossoAFatura: "Endosso A · faturamento",
  endossoACorrecao: "Endosso A · correção",
  endossoC: "Endosso C",
  endossoB: "Endosso B",
  endossoD: "Endosso D",
};

type IssuanceCategory = keyof typeof ISSUANCE_CATEGORIES;
type EndorsementCategory = Exclude<IssuanceCategory, "apolices">;
export type IssuanceGranularity = "month" | "quarter" | "year";
export type IssuanceKind = "all" | "policy" | "endorsement";
export type EndorsementFilter = "all" | EndorsementCategory;
const categories = Object.keys(ISSUANCE_CATEGORIES) as IssuanceCategory[];

export const CORRECTION_BANDS = {
  all: "Todas as faixas",
  "0": "Sem correções",
  "1": "1 correção",
  "2-4": "2 a 4 correções",
  "5+": "5 ou mais correções",
};
export type CorrectionBand = keyof typeof CORRECTION_BANDS;

interface IssuanceMonth extends Partial<Record<IssuanceCategory, number>> {
  month: string;
  label: string;
}

function periodOf(month: string, granularity: IssuanceGranularity) {
  if (granularity === "month") return month;
  const year = month.slice(0, 4);
  if (granularity === "year") return year;
  return year + "-T" + Math.ceil(Number(month.slice(5)) / 3);
}

export function deriveOperationalIssuance(
  rows: readonly IssuanceMonth[],
  bounds: Bounds,
  granularity: IssuanceGranularity,
  kind: IssuanceKind,
  endorsement: EndorsementFilter,
) {
  const selected = categories.filter(
    (category) =>
      kind === "all" ||
      (kind === "policy" && category === "apolices") ||
      (kind === "endorsement" &&
        category !== "apolices" &&
        (endorsement === "all" || category === endorsement)),
  );
  const periods = new Map<
    string,
    { period: string; label: string; total: number } & Record<IssuanceCategory, number>
  >();
  const seen = new Set<IssuanceCategory>();
  let total = 0;
  for (const row of rows) {
    if (!monthWithinRange(row.month, bounds)) continue;
    const period = periodOf(row.month, granularity);
    const bucket = periods.get(period) ?? {
      period,
      label: granularity === "month" ? row.label : period,
      total: 0,
      apolices: 0,
      endossoAFatura: 0,
      endossoACorrecao: 0,
      endossoB: 0,
      endossoC: 0,
      endossoD: 0,
    };
    for (const category of selected) {
      const count = row[category] ?? 0;
      bucket[category] += count;
      bucket.total += count;
      total += count;
      if (count > 0) seen.add(category);
    }
    periods.set(period, bucket);
  }
  return {
    total,
    series: Array.from(periods.values()).sort((left, right) =>
      left.period.localeCompare(right.period),
    ),
    categories: selected.filter((category) => selected.length === 1 || seen.has(category)),
  };
}

function matchesBand(value: number, band: CorrectionBand) {
  switch (band) {
    case "0":
      return value === 0;
    case "1":
      return value === 1;
    case "2-4":
      return value >= 2 && value <= 4;
    case "5+":
      return value >= 5;
    case "all":
      return true;
  }
}

export function deriveOperationalCorrections(
  policies: readonly {
    state?: PortfolioState | null;
    correctionMonths: string[];
    undatedCorrections?: number;
  }[],
  bounds: Bounds,
  states: readonly PortfolioState[] | undefined,
  band: CorrectionBand,
) {
  const counts: number[] = [];
  let totalCorrections = 0;
  let unknownCurrentState = 0;
  let excludedUnknownDate = 0;
  for (const policy of policies) {
    if (!policy.state) unknownCurrentState++;
    if (states && (!policy.state || !states.includes(policy.state))) continue;
    const undated = policy.undatedCorrections ?? 0;
    if (undated > 0 && (bounds.from || bounds.to)) {
      excludedUnknownDate++;
      continue;
    }
    const count =
      policy.correctionMonths.filter((month) => monthWithinRange(month, bounds)).length + undated;
    if (!matchesBand(count, band)) continue;
    counts.push(count);
    totalCorrections += count;
  }
  return {
    buckets: buildDynamicHistogram(counts),
    totalCorrections,
    totalPolicies: counts.length,
    unknownCurrentState,
    excludedUnknownDate,
  };
}
