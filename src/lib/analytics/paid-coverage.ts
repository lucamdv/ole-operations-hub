import { isCivilDate } from "./date-filter.ts";

export type Frequency = "monthly" | "annual";
export interface CoverageBucket {
  date: string;
  frequency: Frequency;
  contracts: number;
  paid: number[];
  uncertain: number[];
}
export interface PaidCoverage {
  asOf: string;
  buckets: CoverageBucket[];
  excluded: number;
}

export function anniversary(start: string, offset: number) {
  const date = new Date(start + "T00:00:00Z");
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + offset + 1, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export function coverageMatrix(
  data: PaidCoverage,
  frequency: Frequency | "all" = "all",
  from?: string | null,
  to?: string | null,
) {
  const groups = new Map<string, CoverageBucket[]>();
  for (const bucket of data.buckets) {
    if (
      (frequency !== "all" && frequency !== bucket.frequency) ||
      (from && bucket.date < from) ||
      (to && bucket.date > to) ||
      !isCivilDate(bucket.date) ||
      bucket.date > data.asOf
    )
      continue;
    const month = bucket.date.slice(0, 7);
    const rows = groups.get(month) ?? [];
    rows.push(bucket);
    groups.set(month, rows);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, rows]) => ({
      month,
      contracts: rows.reduce((n, row) => n + row.contracts, 0),
      cells: Array.from({ length: 12 }, (_, offset) => {
        let eligible = 0,
          paid = 0,
          uncertain = 0;
        for (const row of rows) {
          if (anniversary(row.date, offset) > data.asOf) continue;
          eligible += row.contracts;
          paid += row.paid[offset]!;
          uncertain += row.uncertain[offset]!;
        }
        return eligible
          ? {
              eligible,
              paid,
              uncertain,
              percent: uncertain ? null : (paid * 100) / eligible,
            }
          : null;
      }),
    }));
}
