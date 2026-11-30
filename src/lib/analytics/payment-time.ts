import { originalEmissionInstant } from "../excelsior/original-emission.ts";
import { isCivilDate, withinRange } from "./date-filter.ts";
import type { BillingCadence } from "./billing-schedule.ts";

const DAY_MS = 86_400_000;
const FORTALEZA = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit",
});

export const PAYMENT_TIME_PERSPECTIVES = {
  all: "Geral", acquisition: "Aquisição", recurring: "Recorrência",
} as const;
export const PAYMENT_TIME_CADENCES = { all: "Todas", monthly: "Mensal", annual: "Anual" } as const;
type Perspective = "acquisition" | "recurring";
type Exclusion = "missingEvidence" | "negative" | "unverified" | "unclassified";

export interface PaymentTimeFilters {
  perspective: keyof typeof PAYMENT_TIME_PERSPECTIVES;
  cadence: keyof typeof PAYMENT_TIME_CADENCES;
  from: string | null;
  to: string | null;
}

export const DEFAULT_PAYMENT_TIME_FILTERS: PaymentTimeFilters = {
  perspective: "all", cadence: "all", from: null, to: null,
};

export function normalizePaymentTimeOptions(value: unknown) {
  const fields = value && typeof value === "object" ? value as Partial<PaymentTimeFilters> : {};
  const perspective = fields.perspective === "acquisition" || fields.perspective === "recurring"
    ? fields.perspective : "all";
  const cadence = fields.cadence === "monthly" || fields.cadence === "annual" ? fields.cadence : "all";
  return { perspective, cadence } as const;
}

export type PaymentTimeOptions = ReturnType<typeof normalizePaymentTimeOptions>;

export function paymentTimeScope({ perspective, cadence }: PaymentTimeOptions) {
  return [PAYMENT_TIME_PERSPECTIVES[perspective], cadence === "all" ? "Todas as periodicidades" : PAYMENT_TIME_CADENCES[cadence]] as const;
}

/** Entrada privada montada após a conciliação existente. Cada item é uma obrigação ou um grupo em revisão. */
export interface PaymentTimeSource {
  policyId: string;
  cadence: BillingCadence | null;
  originalIssuance: string | null;
  documentaryIssuance: string | null;
  settlement: string | null;
  settlementDay: string | null;
  verified: boolean;
  replacement?: boolean;
}

export interface PaymentTimeEvidence {
  perspective: Perspective | null;
  cadence: BillingCadence | null;
  issuance: string | null;
  settlement: string | null;
  day: string | null;
  days: number | null;
  sameDay: boolean;
  exclusion: Exclusion | null;
  replacement: boolean;
}

interface Counts {
  sameDay: number;
  missingEvidence: number;
  negative: number;
  unverified: number;
  unclassified: number;
}

interface PaymentTimeDay extends Counts {
  day: string | null;
  perspective: Perspective | null;
  cadence: BillingCadence | null;
  durations: number[];
}

export interface PaymentTimeSeries {
  days: PaymentTimeDay[];
  undated: PaymentTimeDay[];
  asOf: string;
}

const zeroCounts = (): Counts => ({ sameDay: 0, missingEvidence: 0, negative: 0, unverified: 0, unclassified: 0 });

function timeOrNull(value: string | null) {
  return originalEmissionInstant(value);
}

function seconds(value: string) {
  return Date.parse(value.slice(0, 19) + "Z") / 1000;
}

function elapsedDays(issuance: string, settlement: string) {
  const difference = seconds(settlement) - seconds(issuance);
  const fraction = (Number(settlement.slice(20, 26)) - Number(issuance.slice(20, 26))) / 1e6;
  return (difference + fraction) / 86_400;
}

function civilDay(instant: string) {
  return FORTALEZA.format(seconds(instant) * 1000);
}

export function buildPaymentTimeSeries(
  sources: readonly PaymentTimeSource[],
  asOf: string,
  onEvidence?: (rows: PaymentTimeEvidence[]) => void,
): PaymentTimeSeries {
  type Candidate = PaymentTimeSource & { instant: string | null; day: string | null };
  const byPolicy = new Map<string, Candidate[]>();
  for (const source of sources) {
    const instant = timeOrNull(source.settlement);
    const day = instant ? civilDay(instant) : isCivilDate(source.settlementDay) ? source.settlementDay : null;
    if (day && day > asOf) continue;
    const rows = byPolicy.get(source.policyId) ?? [];
    rows.push({ ...source, instant, day });
    byPolicy.set(source.policyId, rows);
  }

  const grouped = new Map<string, PaymentTimeDay>();
  const evidence: PaymentTimeEvidence[] | undefined = onEvidence ? [] : undefined;
  for (const rows of byPolicy.values()) {
    const verified = rows.filter(row => row.verified);
    const dated = verified.filter(row => row.day !== null);
    dated.sort((a, b) => a.day!.localeCompare(b.day!) || (a.instant ?? "").localeCompare(b.instant ?? ""));
    const firstDay = dated[0]?.day;
    const firstGroup = dated.filter(row => row.day === firstDay);
    const firstInstant = firstGroup.every(row => row.instant !== null) ? firstGroup[0]?.instant : null;
    const firstCandidates = firstInstant ? firstGroup.filter(row => row.instant === firstInstant) : firstGroup;
    const uncertainFirst = rows.some(row => !row.day || (!row.verified && (!firstDay || row.day <= firstDay)));
    for (const row of rows) {
      const isLater = row.day && firstDay && (row.day > firstDay ||
        (row.day === firstDay && firstInstant && row.instant && row.instant > firstInstant));
      const perspective: Perspective | null = isLater ? "recurring"
        : rows.length === 1 || (!uncertainFirst && firstCandidates.length === 1 && firstCandidates[0] === row)
          ? "acquisition" : null;
      const issuance = timeOrNull(perspective === "acquisition" ? row.originalIssuance : row.documentaryIssuance);
      const duration = issuance && row.instant ? elapsedDays(issuance, row.instant) : null;
      const exclusion: Exclusion | null = !row.verified ? "unverified" : !perspective ? "unclassified"
        : duration === null ? "missingEvidence" : duration < 0 ? "negative" : null;
      const sameDay = duration !== null && duration >= 0 && !!issuance && civilDay(issuance) === row.day;
      const key = JSON.stringify([row.day, perspective, row.cadence]);
      const group = grouped.get(key) ?? {
        day: row.day, perspective, cadence: row.cadence, durations: [], ...zeroCounts(),
      };
      if (exclusion) group[exclusion] += 1;
      else if (duration !== null) {
        group.durations.push(duration);
        if (sameDay) group.sameDay += 1;
      }
      grouped.set(key, group);
      evidence?.push({ perspective, cadence: row.cadence, issuance, settlement: row.instant,
        day: row.day, days: duration, exclusion, sameDay: !exclusion && sameDay,
        replacement: row.replacement === true });
    }
  }
  if (evidence) onEvidence?.(evidence);
  const groups = [...grouped.values()];
  return { asOf, days: groups.filter(row => row.day), undated: groups.filter(row => !row.day) };
}

function summarize(buckets: readonly PaymentTimeDay[]) {
  const durations: number[] = [];
  const counts = zeroCounts();
  for (const bucket of buckets) {
    for (const duration of bucket.durations) durations.push(duration);
    for (const name of Object.keys(counts) as (keyof Counts)[]) counts[name] += bucket[name];
  }
  durations.sort((a, b) => a - b);
  const analyzed = durations.length;
  const middle = Math.floor(analyzed / 2);
  const excluded = counts.missingEvidence + counts.negative + counts.unverified + counts.unclassified;
  return {
    ...counts, analyzed, excluded,
    meanDays: analyzed ? durations.reduce((sum, duration) => sum + duration, 0) / analyzed : null,
    medianDays: analyzed ? (durations[middle]! + durations[Math.floor((analyzed - 1) / 2)]!) / 2 : null,
    sameDayPercent: analyzed ? counts.sameDay * 100 / analyzed : null,
    coveragePercent: analyzed + excluded ? analyzed * 100 / (analyzed + excluded) : null,
  };
}

const utcDay = (day: string) => Date.parse(day + "T00:00:00Z");
const dateFrom = (time: number) => new Date(time).toISOString().slice(0, 10);

export function derivePaymentTime(series: PaymentTimeSeries, filters?: Partial<PaymentTimeFilters>) {
  const { perspective, cadence, from, to } = { ...DEFAULT_PAYMENT_TIME_FILTERS, ...filters };
  const scopeCadence = (row: PaymentTimeDay) => cadence === "all" || row.cadence === cadence;
  const scope = (row: PaymentTimeDay) => scopeCadence(row) && (perspective === "all" || row.perspective === perspective);
  const allDays = series.days.filter(scope);
  const days = allDays.filter(row => withinRange(row.day, { from, to }));
  const undatedExcluded = summarize(series.undated.filter(row => scope(row) || (!row.perspective && scopeCadence(row)))).excluded;
  const unclassifiedExcluded = summarize([...series.days, ...series.undated].filter(row =>
    !row.perspective && scopeCadence(row) && (row.day ? withinRange(row.day, { from, to }) : !from && !to),
  )).excluded;
  const summary = summarize(from || to ? days : [...days, ...series.undated.filter(scope)]);
  const byMonth = new Map<string, PaymentTimeDay[]>();
  for (const row of days) {
    const month = row.day!.slice(0, 7);
    const bucket = byMonth.get(month) ?? [];
    bucket.push(row);
    byMonth.set(month, bucket);
  }
  const observed = [...byMonth.keys()].sort();
  const months: (ReturnType<typeof summarize> & { month: string })[] = [];
  if (observed.length) {
    const cursor = new Date(observed[0] + "-01T00:00:00Z");
    const end = utcDay(observed.at(-1)! + "-01");
    while (+cursor <= end) {
      const month = cursor.toISOString().slice(0, 7);
      months.push({ month, ...summarize(byMonth.get(month) ?? []) });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }
  let deltaDays: number | null = null;
  if (from && to && from <= to && to <= series.asOf && !undatedExcluded && !unclassifiedExcluded &&
      summary.excluded === 0 && summary.meanDays !== null && +from.slice(0, 4) > 1) {
    const start = utcDay(from);
    const length = utcDay(to) - start + DAY_MS;
    const priorBounds = { from: dateFrom(start - length), to: dateFrom(start - DAY_MS) };
    const prior = summarize(allDays.filter(row => withinRange(row.day, priorBounds)));
    const priorUnclassified = series.days.some(row => !row.perspective && scopeCadence(row) && withinRange(row.day, priorBounds));
    if (!prior.excluded && !priorUnclassified && prior.meanDays !== null) deltaDays = summary.meanDays - prior.meanDays;
  }
  return { summary, months, deltaDays, undatedExcluded, unclassifiedExcluded };
}
