import { isCivilDate } from "./date-filter.ts";
import { policyStatusReader } from "./policy-status-reader.ts";
import { buildFinancialReadModel, receiptClosingPopulation } from "./financial-read-model.ts";
import type { BillingRecord } from "../billing/status.ts";
import type { InitialForecast } from "./receipt-forecast-store.server.ts";

export interface MonthCut {
  as_of: string;
  captured_at: string;
  documents: {
    numero_apolice: string;
    numero_endosso: string;
    kind: "O" | "A" | "C";
    issued?: string;
    reason?: string;
    description?: string;
    cancellation?: string;
    target?: string;
    payments?: unknown;
  }[];
  billing: (Omit<BillingRecord, "id_parcela_seguradora" | "numero_proposta"> & {
    id: string;
    valor_total: string | number | null;
  })[];
}

// V1 freezes the default threshold independently of dashboard filters.
export function estimateMonthEnd(
  cut: MonthCut,
  approvedPredecessors: Parameters<typeof buildFinancialReadModel>[3]["approvedPredecessors"],
): InitialForecast | null {
  const asOf = cut.as_of;
  if (!isCivilDate(asOf)) return null;
  const next = new Date(Date.parse(asOf) + 86_400_000).toISOString().slice(0, 10);
  if (!next.endsWith("-01")) return null;
  const month = next.slice(0, 7);
  const thresholdDays = 10;
  const emissions = cut.documents.map((d) => {
    const base = { pagamento: d.payments };
    const details = {
      motivo_endosso: d.reason, descricao_motivo_endosso: d.description,
      tipo_cancelamento: d.cancellation, numero_endosso_cancelado: d.target,
    };
    const proposta = d.kind === "O" ? { ...base, data_emissao: d.issued } : {
      [`endosso_${d.kind}`]: {
        data_emissao: d.issued,
        [`proposta_endosso_${d.kind}`]: d.kind === "A" ? { ...details, proposta: base } : { ...details, ...base },
      },
    };
    return { numero_apolice: d.numero_apolice, numero_endosso: d.numero_endosso, proposta };
  });
  const policies = emissions.filter((e) => e.numero_endosso === "000000");
  const billing = cut.billing.map(row => ({ ...row, id_parcela_seguradora: null, numero_proposta: null }));
  const reader = policyStatusReader(emissions, billing, thresholdDays, asOf);
  const policyStatuses = new Map(policies.map(p => [p.numero_apolice, reader.statusOf(p.numero_apolice)]));
  const model = buildFinancialReadModel(policies, emissions, reader.dedupedBilling, {
    asOf, thresholdDays, policyStatuses, approvedPredecessors, captureClosingPopulation: true,
  });
  const forecast = model.forecast.months.find(row => row.month === month);
  const population = receiptClosingPopulation(model);
  if (!forecast || forecast.status === "unavailable" || !population?.length) return null;
  const usdCents = forecast.regularUsdCents + forecast.atRiskUsdCents;
  if (!Number.isSafeInteger(usdCents) || population.reduce((sum, row) => sum + row.usdCents, 0) !== usdCents ||
      new Set(population.map(row => row.key)).size !== population.length ||
      population.some(row => !row.date.startsWith(month))) return null;
  return {
    asOf, month, thresholdDays, population, usdCents, estimatedUsdCents: forecast.estimatedUsdCents,
    status: "partial", captureBasis: "estimated_close", capturedAt: cut.captured_at,
  };
}
