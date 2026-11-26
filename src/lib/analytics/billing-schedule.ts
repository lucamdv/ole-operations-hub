import { isCivilDate } from "./date-filter.ts";

export type BillingCadence = "monthly" | "annual";

interface BillingPeriod {
  cadence: BillingCadence;
  start: string;
  endExclusive: string;
}

interface BillingObservationOptions {
  /** Cadência corroborada, quando o documento não a registra na descrição. */
  cadence?: BillingCadence;
  excludeFromLearning?: boolean;
}

export interface BillingScheduleObservation {
  period: (BillingPeriod & { source: "description" | "coverage" }) | null;
  emissionDate: string | null;
  dueDate: string | null;
  dueOffsetDays: number | null;
  excludeFromLearning: boolean;
}

interface ProjectedBillingDate {
  date: string;
  source: "rule" | "policy_history";
}

export interface BillingRenewal extends BillingPeriod {
  emission: ProjectedBillingDate | null;
  due: ProjectedBillingDate | null;
  premiumUsdCents: number | null;
}

interface BillingProjectionInput {
  history: readonly BillingScheduleObservation[];
  asOf: string;
  premiumUsdCents: number | null;
  provenOffsets?: { emissionDays?: number; dueDays?: number };
}

const DAY_MS = 86_400_000;
const FORTALEZA_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Fortaleza",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const ISO_TIMESTAMP =
  /^(\d{4}-\d{2}-\d{2})[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i;

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseProposal(value: unknown) {
  if (typeof value !== "string") return object(value);
  try {
    return object(JSON.parse(value));
  } catch {
    return {};
  }
}

function recordedDate(value: unknown) {
  if (typeof value !== "string") return null;
  const civil = isCivilDate(value) ? value : ISO_TIMESTAMP.exec(value)?.[1];
  return isCivilDate(civil) ? civil : null;
}

function actualEmissionDate(value: unknown) {
  if (typeof value !== "string") return null;
  const civil = recordedDate(value);
  if (!civil) return null;
  // Civil dates and timestamps without an offset already express the operation's local date.
  if (!ISO_TIMESTAMP.exec(value)?.[2]) return civil;
  const time = new Date(value.replace(" ", "T"));
  return Number.isFinite(+time) ? FORTALEZA_DATE.format(time) : null;
}

function periodBoundary(start: string, cadence: BillingCadence) {
  const date = new Date(start + "T00:00:00Z");
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + (cadence === "monthly" ? 1 : 12), 1);
  const targetMonth = date.getUTCMonth();
  date.setUTCDate(day);
  // A day beyond the target month's length continues on the first day of the next month.
  if (date.getUTCMonth() !== targetMonth) date.setUTCDate(1);
  const end = date.toISOString().slice(0, 10);
  return isCivilDate(end) ? end : null;
}

function dayOffset(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / DAY_MS;
}

function fromCoverage(
  proposal: Record<string, unknown>,
  cadence: BillingCadence,
): BillingScheduleObservation["period"] {
  if (!Array.isArray(proposal.itens)) return null;
  let period: BillingScheduleObservation["period"] = null;
  for (const item of proposal.itens) {
    const { coberturas } = object(item);
    if (!Array.isArray(coberturas)) continue;
    for (const coverage of coberturas) {
      const dates = object(object(coverage).datas);
      const start = recordedDate(dates.inicio_vigencia_cobertura);
      const endExclusive = recordedDate(dates.fim_vigencia_cobertura);
      if (!start || !endExclusive || endExclusive !== periodBoundary(start, cadence)) return null;
      if (period && (period.start !== start || period.endExclusive !== endExclusive)) return null;
      period = { cadence, start, endExclusive, source: "coverage" };
    }
  }
  return period;
}

function readPeriod(
  proposal: Record<string, unknown>,
  rawDescription: unknown,
  knownCadence?: BillingCadence,
): BillingScheduleObservation["period"] {
  const description =
    typeof rawDescription === "string"
      ? rawDescription.normalize("NFD").replace(/\p{M}/gu, "").trim()
      : "";
  const frequency = /^fatura\s+(mensal|anual)\b/i.exec(description)?.[1]?.toLowerCase();
  const declaredCadence =
    frequency === "mensal" ? "monthly" : frequency === "anual" ? "annual" : null;
  if (knownCadence && declaredCadence && knownCadence !== declaredCadence) return null;
  const brackets = description.match(/\[|\]/g);
  if (declaredCadence && brackets) {
    const dates = /\[\s*(\d{4}-\d{2}-\d{2})\s*\]\s+ate\s+\[\s*(\d{4}-\d{2}-\d{2})\s*\]/i.exec(
      description,
    );
    const start = dates?.[1];
    const endExclusive = dates?.[2];
    return brackets.length === 4 &&
      isCivilDate(start) &&
      isCivilDate(endExclusive) &&
      start < endExclusive
      ? { cadence: declaredCadence, start, endExclusive, source: "description" }
      : null;
  }
  const cadence = declaredCadence ?? knownCadence;
  return cadence ? fromCoverage(proposal, cadence) : null;
}

export function readBillingSchedule(
  proposal: unknown,
  dueDate?: unknown,
  options?: BillingObservationOptions,
): BillingScheduleObservation {
  const raw = parseProposal(proposal);
  const a = object(raw.endosso_A);
  const inner = object(a.proposta_endosso_A);
  const isBase = !Object.keys(raw).some((key) => key.startsWith("endosso_"));
  const period = readPeriod(
    isBase ? raw : object(inner.proposta),
    inner.descricao_motivo_endosso,
    options?.cadence,
  );
  const due = recordedDate(dueDate);
  return {
    period,
    emissionDate: actualEmissionDate(isBase ? raw.data_emissao : a.data_emissao),
    dueDate: due,
    dueOffsetDays: due && period ? dayOffset(period.start, due) : null,
    excludeFromLearning: options?.excludeFromLearning === true,
  };
}

interface IssuedPeriod extends BillingPeriod {
  observations: BillingScheduleObservation[];
}

function issuedPeriods(history: readonly BillingScheduleObservation[], asOf: string) {
  const periods = new Map<string, IssuedPeriod>();
  for (const observation of history) {
    const { period, emissionDate } = observation;
    if (!period || !isCivilDate(emissionDate) || emissionDate > asOf) continue;
    const { start, endExclusive, cadence } = period;
    if (!isCivilDate(start) || !isCivilDate(endExclusive) || start >= endExclusive) continue;
    const key = start + ":" + endExclusive + ":" + cadence;
    const existing = periods.get(key);
    if (existing) existing.observations.push(observation);
    else periods.set(key, { start, endExclusive, cadence, observations: [observation] });
  }
  return [...periods.values()].sort((left, right) => right.start.localeCompare(left.start));
}

function consistentOffset(periods: readonly IssuedPeriod[], dateField: "emissionDate" | "dueDate") {
  const offsets = periods.flatMap(({ start, observations }) => {
    const distinct = new Set<number>();
    for (const observation of observations) {
      const date = observation[dateField];
      if (observation.excludeFromLearning || !isCivilDate(date)) continue;
      if (dateField === "dueDate" && date < start) continue;
      distinct.add(dayOffset(start, date));
    }
    return [...distinct];
  });
  if (offsets.length >= 2 && offsets.every((offset) => offset === offsets[0])) return offsets[0];
  return null;
}

function shiftCivilDate(start: string, offset: number | null | undefined) {
  if (typeof offset !== "number" || !Number.isSafeInteger(offset)) return null;
  const date = new Date(Date.parse(start) + offset * DAY_MS);
  const day = Number.isFinite(+date) ? date.toISOString().slice(0, 10) : null;
  return isCivilDate(day) ? day : null;
}

function projectDate(
  start: string,
  periods: readonly IssuedPeriod[],
  field: "emissionDate" | "dueDate",
  proven: number | undefined,
): ProjectedBillingDate | null {
  const ruleDate = shiftCivilDate(start, proven);
  if (ruleDate) return { date: ruleDate, source: "rule" };
  const observedDate = shiftCivilDate(start, consistentOffset(periods, field));
  return observedDate ? { date: observedDate, source: "policy_history" } : null;
}

/** Projects one period after the last issued boundary of the same policy. */
export function projectNextBilling(input: BillingProjectionInput): BillingRenewal | null {
  const { asOf, history, premiumUsdCents, provenOffsets } = input;
  if (!isCivilDate(asOf)) return null;
  const [latest, ...earlier] = issuedPeriods(history, asOf);
  if (!latest || latest.endExclusive < asOf) return null;
  if (earlier.some((period) => period.endExclusive > latest.start)) return null;

  const { cadence, endExclusive: start } = latest;
  const endExclusive = periodBoundary(start, cadence);
  if (!endExclusive) return null;

  const contiguous = [latest];
  let boundary = latest.start;
  for (const period of earlier) {
    if (period.endExclusive !== boundary || period.cadence !== cadence) break;
    contiguous.push(period);
    boundary = period.start;
  }
  return {
    cadence,
    start,
    endExclusive,
    emission: projectDate(start, contiguous, "emissionDate", provenOffsets?.emissionDays),
    due: projectDate(start, contiguous, "dueDate", provenOffsets?.dueDays),
    premiumUsdCents:
      premiumUsdCents !== null && Number.isSafeInteger(premiumUsdCents) && premiumUsdCents >= 0
        ? premiumUsdCents
        : null,
  };
}
