import { isCivilDate } from "./date-filter.ts";

interface VerifiedCounts {
  retained: number;
  recovered: number;
}

type CohortCell =
  | { status: "future" | "unknown" }
  | { status: "entry" | "observed"; insuredCount: number; percent: number }
  | ({ status: "verified"; percent: number } & VerifiedCounts);

interface CohortOptions {
  days: readonly { date: string; insuredCount: number }[];
  referenceMonth: string;
  from?: string | null;
  to?: string | null;
  periods: number;
  activity?: readonly { date: string; month: string; insuredCount: number }[];
  verified?: ReadonlyMap<string, ReadonlyMap<number, VerifiedCounts>>;
}

function monthIndex(month: string) {
  const [year, position] = month.split("-").map(Number);
  return year! * 12 + position! - 1;
}

export function buildCohortMatrix({ days, referenceMonth, from, to, periods, activity, verified }: CohortOptions) {
  const months = new Map<string, number>();
  const fullMonths = new Map<string, number>();
  const includedDates = new Set<string>();
  for (const { date, insuredCount } of days) {
    if (!isCivilDate(date) || insuredCount <= 0 || !Number.isSafeInteger(insuredCount)) continue;
    const month = date.slice(0, 7);
    if (month > referenceMonth) continue;
    fullMonths.set(month, (fullMonths.get(month) ?? 0) + insuredCount);
    if ((from && date < from) || (to && date > to)) continue;
    includedDates.add(date);
    months.set(month, (months.get(month) ?? 0) + insuredCount);
  }
  const observed = new Map<string, Map<number, number>>();
  for (const { date, month, insuredCount } of activity ?? []) {
    if (!includedDates.has(date) || !isCivilDate(`${month}-01`) || month > referenceMonth ||
      !Number.isSafeInteger(insuredCount) || insuredCount <= 0) continue;
    const entry = date.slice(0, 7);
    const offset = monthIndex(month) - monthIndex(entry);
    if (offset < 0) continue;
    const counts = observed.get(entry) ?? new Map<number, number>();
    counts.set(offset, (counts.get(offset) ?? 0) + insuredCount);
    observed.set(entry, counts);
  }
  return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, insuredCount]) => {
    const elapsed = monthIndex(referenceMonth) - monthIndex(month);
    const evidence = insuredCount === fullMonths.get(month) ? verified?.get(month) : undefined;
    const cells = Array.from({ length: periods }, (_, offset): CohortCell => {
      if (offset > elapsed) return { status: "future" };
      if (activity) {
        if (offset === 0) return { status: "entry", insuredCount, percent: 100 };
        const paid = observed.get(month)?.get(offset) ?? 0;
        return paid <= insuredCount
          ? { status: "observed", insuredCount: paid, percent: paid / insuredCount * 100 }
          : { status: "unknown" };
      }
      const counts = evidence?.get(offset);
      if (!counts || !Number.isSafeInteger(counts.retained) || !Number.isSafeInteger(counts.recovered) ||
        counts.retained < 0 || counts.retained > insuredCount ||
        counts.recovered < 0 || counts.recovered > counts.retained) return { status: "unknown" };
      return { status: "verified", ...counts, percent: counts.retained / insuredCount * 100 };
    });
    return { month, insuredCount, cells };
  });
}
