import { isCivilDate } from "./date-filter.ts";

interface VerifiedCounts {
  retained: number;
  recovered: number;
}

type CohortCell =
  | { status: "future" | "unknown" }
  | ({ status: "verified"; percent: number } & VerifiedCounts);

interface CohortOptions {
  days: readonly { date: string; insuredCount: number }[];
  referenceMonth: string;
  from?: string | null;
  to?: string | null;
  periods: number;
  verified?: ReadonlyMap<string, ReadonlyMap<number, VerifiedCounts>>;
}

function monthIndex(month: string) {
  const [year, position] = month.split("-").map(Number);
  return year! * 12 + position! - 1;
}

export function buildCohortMatrix({ days, referenceMonth, from, to, periods, verified }: CohortOptions) {
  const months = new Map<string, number>();
  const fullMonths = new Map<string, number>();
  for (const { date, insuredCount } of days) {
    if (!isCivilDate(date) || insuredCount <= 0 || !Number.isSafeInteger(insuredCount)) continue;
    const month = date.slice(0, 7);
    if (month > referenceMonth) continue;
    fullMonths.set(month, (fullMonths.get(month) ?? 0) + insuredCount);
    if ((from && date < from) || (to && date > to)) continue;
    months.set(month, (months.get(month) ?? 0) + insuredCount);
  }
  return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, insuredCount]) => {
    const elapsed = monthIndex(referenceMonth) - monthIndex(month);
    const evidence = insuredCount === fullMonths.get(month) ? verified?.get(month) : undefined;
    const cells = Array.from({ length: periods }, (_, offset): CohortCell => {
      if (offset > elapsed) return { status: "future" };
      const counts = evidence?.get(offset);
      if (!counts || !Number.isSafeInteger(counts.retained) || !Number.isSafeInteger(counts.recovered) ||
        counts.retained < 0 || counts.retained > insuredCount ||
        counts.recovered < 0 || counts.recovered > counts.retained) return { status: "unknown" };
      return { status: "verified", ...counts, percent: counts.retained / insuredCount * 100 };
    });
    return { month, insuredCount, cells };
  });
}
