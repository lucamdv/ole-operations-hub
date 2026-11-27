import { receiptForecastSnapshotTable } from "../../integrations/supabase/client.server.ts";
import { isCivilDate } from "./date-filter.ts";
import type { FinancialReadModel } from "./financial-read-model.ts";

type ForecastStatus = "complete" | "partial";

interface ForecastValue {
  asOf: string;
  usdCents: number;
  estimatedUsdCents: number;
  status: ForecastStatus;
  thresholdDays: number;
}

interface InitialForecast extends ForecastValue {
  month: string;
}

export interface ReceiptForecastComparison {
  month: string;
  initial: ForecastValue | null;
  revised: ForecastValue | null;
  realized: { usdCents: number; status: ForecastStatus } | null;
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
};

const snapshotColumns =
  "month, as_of, threshold_days, regular_usd_cents, at_risk_usd_cents, estimated_usd_cents, status";
const unavailable: ReceiptForecastCapture = { status: "unavailable", snapshot: null };

function isForecastStatus(status: string): status is ForecastStatus {
  return status === "complete" || status === "partial";
}

function fromSnapshot(row: SnapshotRow): InitialForecast {
  return {
    month: row.month.slice(0, 7),
    asOf: row.as_of,
    usdCents: row.regular_usd_cents + row.at_risk_usd_cents,
    estimatedUsdCents: row.estimated_usd_cents,
    status: row.status,
    thresholdDays: row.threshold_days,
  };
}

export async function readInitialReceiptForecasts(): Promise<InitialForecast[]> {
  const table = receiptForecastSnapshotTable();
  if (!table) return [];
  const { data, error } = await table.select(snapshotColumns).order("month", { ascending: false });
  if (error) {
    if (error.code !== "PGRST205" && error.code !== "42P01") {
      console.error("[Analytics] Leitura da expectativa inicial indisponível", error.code);
    }
    return [];
  }
  return data.map(fromSnapshot);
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
  if (existing) return { status: "existing", snapshot: fromSnapshot(existing) };

  const position = evidence.forecast.months.find((row) => row.month === month);
  if (!position || !isForecastStatus(position.status) || evidence.source.billingRows === 0)
    return unavailable;

  const { data: inserted, error: insertError } = await table
    .upsert(
      {
        month: monthStart,
        as_of: asOf,
        threshold_days: thresholdDays,
        regular_usd_cents: position.regularUsdCents,
        at_risk_usd_cents: position.atRiskUsdCents,
        estimated_usd_cents: position.estimatedUsdCents,
        status: position.status,
      },
      { onConflict: "month", ignoreDuplicates: true },
    )
    .select(snapshotColumns)
    .maybeSingle();
  if (insertError) return unavailable;
  if (inserted) return { status: "created", snapshot: fromSnapshot(inserted) };

  const { data: concurrent } = await table
    .select(snapshotColumns)
    .eq("month", monthStart)
    .maybeSingle();
  return concurrent ? { status: "existing", snapshot: fromSnapshot(concurrent) } : unavailable;
}

type ComparisonEvidence = Pick<FinancialReadModel, "asOf"> & {
  forecast: Pick<FinancialReadModel["forecast"], "months">;
  receipts: Pick<FinancialReadModel["receipts"], "days" | "status">;
};

export function compareReceiptForecastMonths(
  evidence: ComparisonEvidence,
  initial: readonly InitialForecast[],
  thresholdDays: number,
): ReceiptForecastComparison[] {
  const { asOf, forecast, receipts } = evidence;
  const initialByMonth = new Map<string, ForecastValue>();
  for (const { month, ...value } of initial) {
    if (value.asOf <= asOf) initialByMonth.set(month, value);
  }
  const revisedByMonth = new Map(forecast.months.map((value) => [value.month, value]));
  const paidByMonth = new Map<string, number>();
  for (const { date, usdCents } of receipts.days) {
    if (date > asOf) continue;
    const month = date.slice(0, 7);
    paidByMonth.set(month, (paidByMonth.get(month) ?? 0) + usdCents);
  }

  const months = new Set([
    ...initialByMonth.keys(),
    ...revisedByMonth.keys(),
    ...paidByMonth.keys(),
  ]);
  return [...months].sort().map((month) => {
    const position = revisedByMonth.get(month);
    const paid =
      paidByMonth.get(month) ??
      (month === asOf.slice(0, 7) && receipts.status === "complete" ? 0 : null);
    return {
      month,
      initial: initialByMonth.get(month) ?? null,
      revised:
        position && isForecastStatus(position.status)
          ? {
              asOf,
              usdCents: position.regularUsdCents + position.atRiskUsdCents,
              estimatedUsdCents: position.estimatedUsdCents,
              status: position.status,
              thresholdDays,
            }
          : null,
      realized:
        paid !== null && receipts.status !== "unavailable"
          ? { usdCents: paid, status: receipts.status }
          : null,
    };
  });
}
