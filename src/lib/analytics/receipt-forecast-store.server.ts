import { prospectiveHistoryAccess, receiptForecastSnapshotTable } from "../../integrations/supabase/client.server.ts";
import type { Json } from "../../integrations/supabase/types";
import { isCivilDate } from "./date-filter.ts";
import { receiptProjectionEvidence, type FinancialReadModel } from "./financial-read-model.ts";

type ForecastStatus = "complete" | "partial";

interface ForecastValue {
  asOf: string;
  usdCents: number;
  estimatedUsdCents: number;
  status: ForecastStatus;
  thresholdDays: number;
  captureBasis?: "prior_close" | "estimated_close" | "opening" | "late";
  capturedAt?: string;
}

export interface InitialForecast extends ForecastValue {
  month: string;
  population: ForecastMember[] | null;
}

interface ForecastMember {
  key: string;
  dueDate: string;
  date: string | null;
  usdCents: number;
}

interface CohortComparison {
  status: ForecastStatus;
  populationCount: number;
  unresolvedCount: number;
  realizedUsdCents: number | null;
  newContractUsdCents: number | null;
  recoveryUsdCents: number | null;
  unplannedRecoveryUsdCents: number | null;
  otherReceiptsUsdCents: number | null;
  lostEligibilityUsdCents: number | null;
  movedUsdCents: number | null;
  closureDeviationUsdCents: number | null;
  finalDeviationUsdCents: number | null;
  toDateDeviationUsdCents: number | null;
  initialUndatedUsdCents: number;
  revisedUndatedUsdCents: number | null;
}

interface ReceiptCurvePoint {
  date: string;
  initialUsdCents: number | null;
  revisedUsdCents: number | null;
  realizedUsdCents: number | null;
}

export interface ReceiptForecastComparison {
  month: string;
  initial: ForecastValue | null;
  closingGap?: true;
  referenceCapture?: ForecastValue;
  revised: ForecastValue | null;
  remaining: ForecastValue | null;
  remainingInCohort: boolean;
  realized: { usdCents: number; status: ForecastStatus } | null;
  cohort: CohortComparison | null;
  curve: ReceiptCurvePoint[];
}

export interface ReceiptForecastCapture {
  status: "created" | "existing" | "unavailable";
  snapshot: ForecastValue | null;
}

type SnapshotRow = {
  month: string;
  as_of: string;
  threshold_days: number;
  regular_usd_cents: number;
  at_risk_usd_cents: number;
  estimated_usd_cents: number;
  status: ForecastStatus;
  population?: Json | null;
  basis?: ForecastValue["captureBasis"];
  captured_at?: string;
};

const snapshotColumns =
  "month, as_of, threshold_days, regular_usd_cents, at_risk_usd_cents, estimated_usd_cents, status";
const populationColumns = `${snapshotColumns}, population` as const;
const unavailable: ReceiptForecastCapture = { status: "unavailable", snapshot: null };

function isForecastStatus(status: string): status is ForecastStatus {
  return status === "complete" || status === "partial";
}

function fromSnapshot(row: SnapshotRow): InitialForecast {
  const month = row.month.slice(0, 7);
  const usdCents = row.regular_usd_cents + row.at_risk_usd_cents;
  const population = parsePopulation(row.population, month, usdCents);
  return {
    month,
    asOf: row.as_of,
    usdCents,
    estimatedUsdCents: row.estimated_usd_cents,
    status: row.status,
    thresholdDays: row.threshold_days,
    ...(row.basis && { captureBasis: row.basis, capturedAt: row.captured_at }),
    population,
  };
}

function parsePopulation(raw: Json | undefined, month: string, usdCents: number) {
  if (!Array.isArray(raw)) return null;
  const members: ForecastMember[] = [];
  const keys = new Set<string>();
  let total = 0;
  for (const member of raw) {
    if (!member || Array.isArray(member) || typeof member !== "object") return null;
    const { key, dueDate, date, usdCents: amount } = member;
    if (
      typeof key !== "string" || !key || keys.has(key) ||
      !isCivilDate(dueDate) || dueDate.slice(0, 7) > month ||
      (date !== null && (!isCivilDate(date) || date.slice(0, 7) !== month)) ||
      typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0
    ) return null;
    keys.add(key);
    total += amount;
    members.push({ key, dueDate, date, usdCents: amount });
  }
  return total === usdCents ? members : null;
}

function publicForecast({ asOf, usdCents, estimatedUsdCents, status, thresholdDays, captureBasis, capturedAt }: ForecastValue) {
  return { asOf, usdCents, estimatedUsdCents, status, thresholdDays, ...(captureBasis && { captureBasis, capturedAt }) };
}

export async function readInitialReceiptForecasts(): Promise<InitialForecast[]> {
  const table = receiptForecastSnapshotTable();
  const history = prospectiveHistoryAccess()?.read("forecasts");
  let rows: SnapshotRow[] = [];
  if (table) {
    const { data, error } = await table.select(populationColumns).order("month", { ascending: false });
    rows = data ?? [];
    // Pilotos que aplicaram somente a primeira migração ainda podem ler a expectativa agregada.
    if (error?.code === "42703" || error?.code === "PGRST204") {
      const previous = await table.select(snapshotColumns).order("month", { ascending: false });
      rows = previous.data ?? [];
    } else if (error && error.code !== "PGRST205" && error.code !== "42P01") {
      console.error("[Analytics] Leitura da expectativa inicial indisponível", error.code);
    }
  }
  const result = await history;
  const pending = result?.data as unknown as { forecasts: SnapshotRow[] } | null;
  const byMonth = new Map(rows.map((row) => [row.month, fromSnapshot(row)]));
  for (const row of pending?.forecasts ?? []) {
    const current = byMonth.get(row.month);
    const snapshot = fromSnapshot(row);
    if (snapshot.population && (!current || snapshot.asOf < current.asOf)) byMonth.set(row.month, snapshot);
  }
  return [...byMonth.values()].sort((a, b) => b.month.localeCompare(a.month));
}

type Projection = NonNullable<ReturnType<typeof receiptProjectionEvidence>>;

export function prepareInitialReceiptForecast(
  evidence: FinancialReadModel,
  thresholdDays: number,
): InitialForecast | null {
  const { asOf } = evidence;
  const month = asOf.slice(0, 7);
  const position = evidence.forecast.months.find((row) => row.month === month);
  const detail = receiptProjectionEvidence(evidence);
  if (!detail || !position || !isForecastStatus(position.status) || !evidence.source.billingRows)
    return null;
  const population: ForecastMember[] = [];
  let paid = 0;
  for (const obligation of detail.obligations) {
    const key = obligation.keys[0];
    if (!key) continue;
    const { payment, remaining } = obligation;
    if (payment?.date?.slice(0, 7) === month && payment.dueDate.slice(0, 7) <= month) {
      paid += payment.usdCents;
      population.push({ key, dueDate: payment.dueDate, date: payment.date, usdCents: payment.usdCents });
    } else if (remaining) {
      const { dueDate } = obligation;
      population.push({ key, dueDate, date: dueDate >= asOf ? dueDate : null, usdCents: remaining.usdCents });
    }
  }
  const usdCents = position.regularUsdCents + position.atRiskUsdCents + paid;
  const validPopulation = parsePopulation(population.map((member) => ({ ...member })), month, usdCents);
  if (!validPopulation || !Number.isSafeInteger(usdCents)) return null;
  const status = position.status === "complete" && evidence.receipts.status === "complete"
    ? "complete" : "partial";
  return { month, asOf, usdCents, estimatedUsdCents: position.estimatedUsdCents, status, thresholdDays, population };
}

/** Captura de homologação, chamada pela ação administrativa a partir da posição do servidor. */
export async function captureInitialReceiptForecast(
  evidence: FinancialReadModel | undefined,
  thresholdDays: number,
): Promise<ReceiptForecastCapture> {
  const table = receiptForecastSnapshotTable();
  if (!table || !evidence || !isCivilDate(evidence.asOf)) return unavailable;
  const { asOf } = evidence;
  const month = asOf.slice(0, 7);
  const monthStart = `${month}-01`;
  const { data: existing, error: readError } = await table
    .select(snapshotColumns)
    .eq("month", monthStart)
    .maybeSingle();
  if (readError) return unavailable;
  if (existing) return { status: "existing", snapshot: publicForecast(fromSnapshot(existing)) };

  const initial = prepareInitialReceiptForecast(evidence, thresholdDays);
  if (!initial?.population) return unavailable;
  const atRisk = evidence.forecast.months.find((row) => row.month === month)!.atRiskUsdCents;

  const { data: inserted, error: insertError } = await table
    .upsert(
      {
        month: monthStart,
        as_of: asOf,
        threshold_days: thresholdDays,
        regular_usd_cents: initial.usdCents - atRisk,
        at_risk_usd_cents: atRisk,
        estimated_usd_cents: initial.estimatedUsdCents,
        status: initial.status,
        population: initial.population.map((member) => ({ ...member })),
      },
      { onConflict: "month", ignoreDuplicates: true },
    )
    .select(snapshotColumns)
    .maybeSingle();
  if (insertError) return unavailable;
  if (inserted) return { status: "created", snapshot: publicForecast(fromSnapshot(inserted)) };

  const { data: concurrent } = await table
    .select(snapshotColumns)
    .eq("month", monthStart)
    .maybeSingle();
  return concurrent
    ? { status: "existing", snapshot: publicForecast(fromSnapshot(concurrent)) }
    : unavailable;
}

type ComparisonEvidence = Pick<FinancialReadModel, "asOf"> & {
  forecast: Pick<FinancialReadModel["forecast"], "months">;
  receipts: Pick<FinancialReadModel["receipts"], "days" | "status">;
};

type VerifiedForecastPosition = {
  asOf: string;
  month: string;
  receiptStatus: FinancialReadModel["receipts"]["status"];
  thresholdDays: number;
  remaining: ForecastValue | null;
};

function accumulatedCurve(
  month: string,
  asOf: string,
  initial: Map<string, number>,
  revised: Map<string, number> | null,
  realized: Map<string, number> | null,
): ReceiptCurvePoint[] {
  const points: ReceiptCurvePoint[] = [];
  const day = new Date(`${month}-01T00:00:00Z`);
  let initialValue = 0;
  let revisedValue = 0;
  let realizedValue = 0;
  for (let date = day.toISOString().slice(0, 10); date.startsWith(month); ) {
    initialValue += initial.get(date) ?? 0;
    revisedValue += revised?.get(date) ?? 0;
    realizedValue += realized?.get(date) ?? 0;
    points.push({
      date,
      initialUsdCents: initial.size ? initialValue : null,
      revisedUsdCents: revised?.size ? revisedValue : null,
      realizedUsdCents: realized && date <= asOf ? realizedValue : null,
    });
    day.setUTCDate(day.getUTCDate() + 1);
    date = day.toISOString().slice(0, 10);
  }
  return points;
}

function addAmount(days: Map<string, number>, date: string, cents: number) {
  days.set(date, (days.get(date) ?? 0) + cents);
}

type ForecastObligation = Projection["obligations"][number];

function matchSnapshot(population: readonly ForecastMember[], projection: Projection) {
  const index = new Map<string, ForecastObligation | null>();
  for (const obligation of projection.obligations) {
    for (const key of obligation.keys) index.set(key, index.has(key) ? null : obligation);
  }
  const countByObligation = new Map<ForecastObligation, number>();
  for (const { key } of population) {
    const obligation = index.get(key);
    if (obligation) {
      countByObligation.set(obligation, (countByObligation.get(obligation) ?? 0) + 1);
    }
  }
  return (key: string) => {
    const obligation = index.get(key);
    return obligation && countByObligation.get(obligation) === 1 ? obligation : index.has(key) ? null : undefined;
  };
}

function compareCohort(
  initial: InitialForecast & { population: ForecastMember[] },
  projection: Projection,
  current: VerifiedForecastPosition,
) {
  const { month, asOf, remaining, receiptStatus, thresholdDays } = current;
  const canRevise = month === asOf.slice(0, 7) && initial.thresholdDays === thresholdDays;
  const match = matchSnapshot(initial.population, projection);
  const initialDays = new Map<string, number>();
  const revisedDays = new Map<string, number>();
  const realizedDays = new Map<string, number>();
  const linked = new Set<ForecastObligation>();
  let unresolvedCount = 0;
  let initialUndatedUsdCents = 0;
  let revisedUndatedUsdCents = 0;
  let realizedUsdCents = 0;
  let remainingUsdCents = 0;
  let estimatedUsdCents = 0;
  let lostEligibilityUsdCents = 0;
  let movedUsdCents = 0;
  for (const member of initial.population) {
    const { key, date, usdCents } = member;
    if (date) addAmount(initialDays, date, usdCents);
    else initialUndatedUsdCents += usdCents;
    const obligation = match(key);
    if (!obligation) {
      // Um sumiço ou um vínculo ambíguo exige investigação. A situação contratual comprovada da
      // mesma apólice pode explicar apenas a perda de uma renovação ainda não emitida.
      if (obligation === undefined && canRevise && key.startsWith("renewal:") &&
          projection.ineligiblePolicies.has(key.split(":")[1]!)) lostEligibilityUsdCents += usdCents;
      else unresolvedCount += 1;
      continue;
    }
    linked.add(obligation);
    const { payment } = obligation;
    if (obligation.paymentStatus === "indeterminate" || (payment && !payment.date)) {
      unresolvedCount += 1;
    } else if (payment?.date?.slice(0, 7) === month && payment.date <= asOf) {
      realizedUsdCents += payment.usdCents;
      addAmount(realizedDays, payment.date, payment.usdCents);
    } else if (canRevise) {
      if (payment || obligation.dueDate.slice(0, 7) > month) movedUsdCents += usdCents;
      else if (obligation.ineligible) lostEligibilityUsdCents += usdCents;
      else if (obligation.remaining) {
        const cents = obligation.remaining.usdCents;
        remainingUsdCents += cents;
        if (obligation.remaining.estimated) estimatedUsdCents += cents;
        if (obligation.dueDate >= asOf) addAmount(revisedDays, obligation.dueDate, cents);
        else revisedUndatedUsdCents += cents;
      } else unresolvedCount += 1;
    }
  }
  let newContractUsdCents = 0;
  let recoveryUsdCents = 0;
  let unplannedRecoveryUsdCents = 0;
  let otherReceiptsUsdCents = 0;
  for (const obligation of projection.obligations) {
    const { payment, issuanceDate } = obligation;
    if (payment?.date?.slice(0, 7) !== month || payment.date > asOf) continue;
    const dueMonth = payment.dueDate.slice(0, 7);
    if (dueMonth < month) {
      recoveryUsdCents += payment.usdCents;
      if (!linked.has(obligation)) unplannedRecoveryUsdCents += payment.usdCents;
    }
    if (linked.has(obligation) || dueMonth < month) continue;
    if (dueMonth === month && issuanceDate && issuanceDate > initial.asOf && issuanceDate <= payment.date) {
      newContractUsdCents += payment.usdCents;
    } else {
      otherReceiptsUsdCents += payment.usdCents;
    }
  }
  const knownCohort = unresolvedCount === 0 || unresolvedCount < initial.population.length;
  const realizedAvailable = realizedDays.size > 0 || (receiptStatus === "complete" && knownCohort);
  const status: ForecastStatus =
    initial.status === "complete" && receiptStatus === "complete" && unresolvedCount === 0
      ? "complete" : "partial";
  const revised = canRevise && realizedAvailable
    ? { asOf, usdCents: remainingUsdCents + realizedUsdCents, estimatedUsdCents, status, thresholdDays }
    : null;
  if (revised) for (const [date, cents] of realizedDays) addAmount(revisedDays, date, cents);
  const cohort: CohortComparison = {
    status, populationCount: initial.population.length, unresolvedCount,
    realizedUsdCents: realizedAvailable ? realizedUsdCents : null,
    newContractUsdCents: receiptStatus !== "unavailable" ? newContractUsdCents : null,
    recoveryUsdCents: receiptStatus !== "unavailable" ? recoveryUsdCents : null,
    unplannedRecoveryUsdCents: receiptStatus !== "unavailable" ? unplannedRecoveryUsdCents : null,
    otherReceiptsUsdCents: receiptStatus !== "unavailable" ? otherReceiptsUsdCents : null,
    lostEligibilityUsdCents: canRevise ? lostEligibilityUsdCents : null,
    movedUsdCents: canRevise ? movedUsdCents : null,
    closureDeviationUsdCents: status === "complete" && revised ? revised.usdCents - initial.usdCents : null,
    finalDeviationUsdCents: status === "complete" && realizedAvailable && month < asOf.slice(0, 7)
      ? realizedUsdCents - initial.usdCents : null,
    toDateDeviationUsdCents: status === "complete" && realizedAvailable && !initialUndatedUsdCents &&
      month === asOf.slice(0, 7) ? realizedUsdCents - initial.population.reduce(
        (total, { date, usdCents }) => total + (date && date <= asOf ? usdCents : 0), 0,
      ) : null,
    initialUndatedUsdCents,
    revisedUndatedUsdCents: revised ? revisedUndatedUsdCents : null,
  };
  return {
    cohort, revised,
    remaining: canRevise && knownCohort
      ? { asOf, usdCents: remainingUsdCents, estimatedUsdCents, status, thresholdDays }
      : remaining,
    remainingInCohort: canRevise && knownCohort,
    curve: accumulatedCurve(month, asOf, initialDays, revised ? revisedDays : null, realizedAvailable ? realizedDays : null),
  };
}

export function compareReceiptForecastMonths(
  evidence: ComparisonEvidence,
  initial: readonly (Omit<InitialForecast, "population"> & { population?: ForecastMember[] | null })[],
  thresholdDays: number,
  { requirePriorClose = false } = {},
): ReceiptForecastComparison[] {
  const { asOf, forecast, receipts } = evidence;
  const initialByMonth = new Map<string, InitialForecast>();
  const referenceByMonth = new Map<string, ForecastValue>();
  for (const value of initial) {
    if (value.asOf > asOf) continue;
    const certified = value.captureBasis === "prior_close" && value.status === "complete" &&
      value.estimatedUsdCents === 0 && value.population && isCivilDate(value.asOf) &&
      Date.parse(`${value.month}-01`) - Date.parse(value.asOf) === 86_400_000;
    const estimate = value.captureBasis === "estimated_close" && value.status === "partial" &&
      value.population?.length && isCivilDate(value.asOf) && !initialByMonth.has(value.month) &&
      Date.parse(`${value.month}-01`) - Date.parse(value.asOf) === 86_400_000;
    if (certified || estimate || (!requirePriorClose && !value.captureBasis && !initialByMonth.has(value.month))) {
      initialByMonth.set(value.month, { ...value, population: value.population ?? null });
    } else if (!referenceByMonth.has(value.month) && value.captureBasis !== "prior_close") {
      referenceByMonth.set(value.month, publicForecast(value));
    }
  }
  const revisedByMonth = new Map(forecast.months.map((value) => [value.month, value]));
  const paidByMonth = new Map<string, { total: number; days: Map<string, number> }>();
  for (const { date, usdCents } of receipts.days) {
    if (date > asOf) continue;
    const month = date.slice(0, 7);
    const bucket = paidByMonth.get(month) ?? { total: 0, days: new Map() };
    bucket.total += usdCents;
    addAmount(bucket.days, date, usdCents);
    paidByMonth.set(month, bucket);
  }

  const months = new Set([
    ...initialByMonth.keys(),
    ...referenceByMonth.keys(),
    ...revisedByMonth.keys(),
    ...paidByMonth.keys(),
  ]);
  const projection = receiptProjectionEvidence(evidence as FinancialReadModel);
  return [...months].sort().map((month) => {
    const position = revisedByMonth.get(month);
    const baseline = initialByMonth.get(month);
    const referenceCapture = referenceByMonth.get(month);
    const closingGap = !baseline && month <= asOf.slice(0, 7) && (requirePriorClose || Boolean(referenceCapture));
    const paid =
      paidByMonth.get(month)?.total ??
      (month === asOf.slice(0, 7) && receipts.status === "complete" ? 0 : null);
    const remaining = position && isForecastStatus(position.status) ? {
      asOf,
      usdCents: position.regularUsdCents + position.atRiskUsdCents,
      estimatedUsdCents: position.estimatedUsdCents,
      status: position.status,
      thresholdDays,
    } : null;
    const realized = paid !== null && receipts.status !== "unavailable" ? { usdCents: paid, status: receipts.status } : null;
    const comparison = baseline?.population && projection ? compareCohort(
      { ...baseline, population: baseline.population }, projection,
      { asOf, month, remaining, thresholdDays, receiptStatus: receipts.status },
    ) : {
      remaining, remainingInCohort: false, revised: null, cohort: null,
      curve: realized ? accumulatedCurve(month, asOf, new Map(), null, paidByMonth.get(month)?.days ?? new Map()) : [],
    };
    return {
      month,
      initial: baseline ? publicForecast(baseline) : null,
      ...(closingGap && { closingGap: true as const, ...(referenceCapture && { referenceCapture }) }),
      ...comparison,
      realized,
    };
  });
}
