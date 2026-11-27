import { CONTRACT_STATES, type PortfolioState } from "./contract-scope.ts";
import { buildDynamicAgeHistogram } from "./dashboard-core.ts";

export interface PortfolioAgePartition {
  state: PortfolioState;
  coverage: string | null;
  total: number;
  ages: Record<number, number>;
}

export interface PortfolioProfessionPartition {
  state: PortfolioState;
  coverage: string | null;
  coverageStartMonth: string | null;
  total: number;
  unrecognized: number;
  conflicting: number;
  counts: Record<string, number>;
}

export interface PortfolioProfile {
  referenceDate: string;
  coverages: Array<{ id: string; label: string }>;
  ages: PortfolioAgePartition[];
  professions: PortfolioProfessionPartition[];
  professionLabels: Record<string, string>;
}

export interface PortfolioProfileBounds {
  from: string | null;
  to: string | null;
}

export interface PortfolioAgeRange {
  min: number;
  max: number;
}

export interface ProfessionRow {
  label: string;
  count: number;
  share: number;
}

export type ProfessionLimit = 5 | 10 | 20 | "all";

export function normalizeProfessionText(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().trim().replace(/\s+/g, " ");
}

export function summarizePortfolioProfessions(
  profile: PortfolioProfile,
  states: readonly PortfolioState[],
  coverage: string | null,
  bounds?: PortfolioProfileBounds,
) {
  let total = 0;
  let unrecognized = 0;
  let conflicting = 0;
  let excludedWithoutCoverageStartMonth = 0;
  const counts = new Map<string, number>();
  const from = bounds?.from?.slice(0, 7);
  const to = bounds?.to?.slice(0, 7);
  for (const partition of profile.professions) {
    if (partition.coverage !== coverage || !states.includes(partition.state)) continue;
    const month = partition.coverageStartMonth;
    if (!month && (from || to)) {
      excludedWithoutCoverageStartMonth += partition.total;
      continue;
    }
    if (month && ((from && month < from) || (to && month > to))) continue;
    total += partition.total;
    unrecognized += partition.unrecognized;
    conflicting += partition.conflicting;
    for (const [profession, count] of Object.entries(partition.counts)) {
      counts.set(profession, (counts.get(profession) ?? 0) + count);
    }
  }

  const classified = Array.from(counts.values()).reduce((sum, count) => sum + count, 0);
  const rows: ProfessionRow[] = Array.from(counts, ([profession, count]) => ({
    label: profile.professionLabels[profession],
    count,
    share: count / total,
  }));
  if (total > classified) {
    rows.push({ label: "Não informado", count: total - classified, share: 1 - classified / total });
  }
  rows.sort(
    (left, right) => right.count - left.count || left.label.localeCompare(right.label, "pt-BR"),
  );
  return { rows, total, classified, unrecognized, conflicting, excludedWithoutCoverageStartMonth };
}

export function selectProfessionRows(
  rows: readonly ProfessionRow[],
  search: string,
  limit: ProfessionLimit,
) {
  const query = normalizeProfessionText(search);
  const matches = rows.filter(({ label }) => normalizeProfessionText(label).includes(query));
  return limit === "all" ? matches : matches.slice(0, limit);
}

export function summarizePortfolioStatus(
  profile: PortfolioProfile,
  states: readonly PortfolioState[],
  coverage: string | null,
) {
  const counts = new Map(
    profile.ages
      .filter((row) => row.coverage === coverage)
      .map(({ state, total }) => [state, total]),
  );
  const selected = CONTRACT_STATES.filter((state) => states.includes(state));
  const total = selected.reduce((sum, state) => sum + (counts.get(state) ?? 0), 0);
  const rows = selected.map((state) => {
    const count = counts.get(state) ?? 0;
    return { state, count, share: total ? count / total : 0 };
  });
  return { total, rows };
}

export function summarizePortfolioAge(
  profile: PortfolioProfile,
  states: readonly PortfolioState[],
  coverage: string | null,
  range?: PortfolioAgeRange,
) {
  let total = 0;
  const counts = new Map<number, number>();
  for (const row of profile.ages) {
    if (row.coverage !== coverage || !states.includes(row.state)) continue;
    total += row.total;
    for (const [key, count] of Object.entries(row.ages)) {
      const age = Number(key);
      counts.set(age, (counts.get(age) ?? 0) + count);
    }
  }

  const known = Array.from(counts.values()).reduce((sum, count) => sum + count, 0);
  const entries = Array.from(counts)
    .filter(([age]) => !range || (age >= range.min && age <= range.max))
    .sort(([left], [right]) => left - right);
  const visible = entries.reduce((sum, [, count]) => sum + count, 0);
  const mean = visible
    ? entries.reduce((sum, [age, count]) => sum + age * count, 0) / visible
    : null;
  const median = visible
    ? (ageAtRank(entries, Math.ceil(visible / 2)) +
        ageAtRank(entries, Math.floor(visible / 2) + 1)) /
      2
    : null;
  const buckets = buildDynamicAgeHistogram(entries.map(([age]) => age)).map((bucket) => {
    const min = Math.max(bucket.min, range?.min ?? 0);
    const max = Math.min(bucket.max, range?.max ?? 120);
    const count = entries.reduce(
      (sum, [age, frequency]) => sum + (age >= min && age <= max ? frequency : 0),
      0,
    );
    return {
      min,
      max,
      label: min === max ? String(min) : `${min}–${max}`,
      count,
      share: count / known,
    };
  });

  return { total, known, missing: total - known, visible, mean, median, buckets };
}

function ageAtRank(entries: Array<[number, number]>, rank: number) {
  for (const [age, count] of entries) {
    rank -= count;
    if (rank <= 0) return age;
  }
  return 0;
}
