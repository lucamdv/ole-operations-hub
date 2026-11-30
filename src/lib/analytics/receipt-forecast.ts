import { isCivilDate } from "./date-filter.ts";
import { isAnalyticsMonth } from "./period-preferences.ts";
import type { PolicyStatus } from "../policies/status.ts";

type Classification = "regular" | "risk" | "excluded" | "indeterminate";

export function canStillPay(status: PolicyStatus | undefined): boolean | null {
  switch (status) {
    case "INADIMPLENTE":
    case "SUSPENSA":
    case "CANCELADA":
      return false;
    case "PAGA":
    case "ABERTA":
    case "ATRASADA":
      return true;
    default:
      return null;
  }
}

interface ReceiptExposure {
  id: string;
  date: string;
  amountUsdCents: number;
  status: PolicyStatus | undefined;
  canPay: boolean | null;
  canRenew: boolean | null;
}

export type ReceiptCandidate = ReceiptExposure &
  ({ kind: "open" } | { kind: "renewal"; policyId: string; cadence: "monthly" | "annual" });

function classify(candidate: ReceiptCandidate): Classification {
  if (canStillPay(candidate.status) === false) return "excluded";
  const requiresRenewal = candidate.kind === "renewal" || candidate.status === "ATRASADA";
  if (candidate.canPay === false || (requiresRenewal && candidate.canRenew === false))
    return "excluded";
  if (
    !candidate.status ||
    candidate.canPay === null ||
    (requiresRenewal && candidate.canRenew === null)
  )
    return "indeterminate";
  return candidate.status === "ATRASADA" ? "risk" : "regular";
}

/** Congele uma posição uma vez, alimentada por obrigações e renovações comprovadas no fechamento. */
export function captureReceiptForecast(
  month: string,
  asOf: string,
  candidates: readonly ReceiptCandidate[],
) {
  if (!isAnalyticsMonth(month) || !isCivilDate(asOf))
    throw new Error("Referência de previsão inválida");
  const counts = new Map<string, number>();
  const annualRenewals = new Map<string, number>();
  for (const candidate of candidates) {
    counts.set(candidate.id, (counts.get(candidate.id) ?? 0) + 1);
    if (candidate.kind === "renewal" && candidate.cadence === "annual") {
      const policyId = candidate.policyId;
      annualRenewals.set(policyId, (annualRenewals.get(policyId) ?? 0) + 1);
    }
  }

  let regularUsdCents = 0;
  let atRiskUsdCents = 0;
  let recoveryUsdCents = 0;
  let recoverableUsdCents = 0;
  let monthObligationsUsdCents = 0;
  const items = candidates.flatMap((candidate) => {
    const validDate = isCivilDate(candidate.date);
    const dueMonth = candidate.date.slice(0, 7);
    const recovery = validDate && candidate.kind === "open" && dueMonth < month;
    if (validDate && dueMonth !== month && !recovery) return [];
    let classification = classify(candidate);
    const validAmount =
      Number.isSafeInteger(candidate.amountUsdCents) && candidate.amountUsdCents >= 0;
    const invalidRenewal =
      candidate.kind === "renewal" &&
      (!candidate.policyId ||
        (candidate.cadence === "annual" && annualRenewals.get(candidate.policyId) !== 1));
    if (
      !validDate ||
      !validAmount ||
      !candidate.id ||
      invalidRenewal ||
      counts.get(candidate.id) !== 1
    )
      classification = "indeterminate";
    if (classification === "regular" || classification === "risk") {
      const cents = candidate.amountUsdCents;
      if (classification === "regular") regularUsdCents += cents;
      else atRiskUsdCents += cents;
      if (recovery) recoveryUsdCents += cents;
      if (candidate.kind === "open") recoverableUsdCents += cents;
      if (candidate.kind === "open" && !recovery) monthObligationsUsdCents += cents;
    }
    return [Object.freeze({ ...candidate, classification, recovery })];
  });

  return Object.freeze({
    month,
    asOf,
    items: Object.freeze(items),
    regularUsdCents,
    atRiskUsdCents,
    recoveryUsdCents,
    recoverableUsdCents,
    monthObligationsUsdCents,
    status: items.some((item) => item.classification === "indeterminate") ? "partial" : "complete",
  } as const);
}

type Forecast = Omit<ReturnType<typeof captureReceiptForecast>, "status"> & {
  readonly status: "complete" | "partial" | "unavailable";
};

export function compareReceiptForecasts(initial: Forecast, updated: Forecast) {
  if (initial.month !== updated.month || initial.asOf > updated.asOf)
    throw new Error("Posições incompatíveis para comparar a previsão");
  const initialEligible = new Set(
    initial.items
      .filter((item) => item.classification === "regular" || item.classification === "risk")
      .map((item) => item.id),
  );
  return {
    initial,
    updated,
    lostEligibilityIds: updated.items
      .filter((item) => item.classification === "excluded" && initialEligible.has(item.id))
      .map((item) => item.id),
  };
}
