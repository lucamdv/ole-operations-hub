import { isCivilDate } from "./date-filter.ts";
import { canStillPay, captureReceiptForecast, type ReceiptCandidate } from "./receipt-forecast.ts";
import type { Reconciliation } from "./financial-reconciliation.ts";
import type { PolicyStatus } from "../policies/status.ts";

interface PolicyEligibility {
  status: PolicyStatus | undefined;
  canPay: boolean | null;
  canRenew: boolean | null;
}

interface CollectionPosition {
  referenceDate: string;
  month: string;
  thresholdDays: number;
  policies: ReadonlyMap<string, PolicyEligibility>;
  renewals?: readonly Extract<ReceiptCandidate, { kind: "renewal" }>[];
}

function coverageStatus(hasGaps: boolean, hasVerifiedData: boolean) {
  return !hasGaps ? "complete" : hasVerifiedData ? "partial" : "unavailable";
}

function combineEligibility(a: boolean | null, b: boolean | null | undefined) {
  if (a === false || b === false) return false;
  return a === true && b === true ? true : null;
}

/** A reconciliação, os estados e a agenda devem corresponder à mesma posição efetiva. */
export function deriveReconciledCollection(result: Reconciliation, position: CollectionPosition) {
  const { referenceDate, month, thresholdDays, policies, renewals = [] } = position;
  if (!isCivilDate(referenceDate) || !Number.isInteger(thresholdDays) || thresholdDays < 1) {
    throw new Error("Fechamento ou prazo de inadimplência inválido");
  }
  const referenceTime = Date.parse(`${referenceDate}T00:00:00Z`);
  const open = result.obligations
    .filter(({ paymentStatus }) => paymentStatus === "open")
    .map((obligation) => ({
      obligation,
      daysOverdue: (referenceTime - Date.parse(`${obligation.dueDate}T00:00:00Z`)) / 86_400_000,
    }));
  const disputedPolicies = new Set(
    open.flatMap(({ obligation, daysOverdue }) => {
      const policy = policies.get(obligation.policyId);
      return !obligation.terminated &&
        daysOverdue >= thresholdDays &&
        policy?.canPay === true &&
        canStillPay(policy.status) === true
        ? [obligation.policyId]
        : [];
    }),
  );
  const candidates: ReceiptCandidate[] = renewals.map((renewal) => {
    const policy = policies.get(renewal.policyId);
    const disputed = disputedPolicies.has(renewal.policyId);
    return {
      ...renewal,
      status: policy?.status,
      canPay: combineEligibility(renewal.canPay, disputed ? null : policy?.canPay),
      canRenew: combineEligibility(renewal.canRenew, disputed ? null : policy?.canRenew),
    };
  });
  const overdue = open.flatMap(({ obligation, daysOverdue }) => {
    const policy = policies.get(obligation.policyId);
    const statusAllowsPayment = canStillPay(policy?.status);
    const disputed = disputedPolicies.has(obligation.policyId);
    let canPay: boolean | null =
      !disputed && policy?.canPay === true && statusAllowsPayment === true ? true : null;
    if (obligation.terminated || statusAllowsPayment === false || policy?.canPay === false) {
      canPay = false;
    }
    candidates.push({
      id: obligation.id,
      kind: "open",
      date: obligation.dueDate,
      amountUsdCents: obligation.amountUsdCents,
      status: policy?.status,
      canPay,
      canRenew: disputed ? null : (policy?.canRenew ?? null),
    });
    if (daysOverdue <= 0) return [];
    return [
      {
        obligationId: obligation.id,
        daysOverdue,
        classification: daysOverdue >= thresholdDays ? "delinquent" : "late",
        canPay,
        outstandingUsdCents: obligation.amountUsdCents,
      } as const,
    ];
  });

  const forecast = captureReceiptForecast(month, referenceDate, candidates);
  const verifiedForecast = forecast.items.some(
    ({ classification }) => classification !== "indeterminate",
  );
  const sourceGaps = result.issues.some(({ affectsOpen }) => affectsOpen !== false);
  const forecastGaps = sourceGaps || forecast.status === "partial";
  const agingGaps = sourceGaps || overdue.some(({ canPay }) => canPay === null);
  const verifiedAging = overdue.some(({ canPay }) => canPay !== null);
  return {
    forecast: Object.freeze({
      ...forecast,
      status: coverageStatus(forecastGaps, verifiedForecast),
    }),
    aging: {
      overdue,
      nonRecoverableCount: overdue.filter(({ canPay }) => canPay === false).length,
      status: coverageStatus(agingGaps, verifiedAging),
      recoverableUsdCents: overdue.reduce(
        (sum, row) => sum + (row.canPay === true ? row.outstandingUsdCents : 0),
        0,
      ),
    },
    coverageStatus: coverageStatus(forecastGaps || agingGaps, verifiedForecast || verifiedAging),
    disputedPolicyCount: disputedPolicies.size,
  };
}

/** Acumulado dos pagamentos atribuídos a clientes com identidade comprovada até o corte. */
export function deriveRealizedLtv(
  result: Reconciliation,
  customerByPolicy: ReadonlyMap<string, string>,
  referenceDate?: string,
) {
  if (referenceDate !== undefined && !isCivilDate(referenceDate))
    throw new Error("Data de corte inválida para LTV");
  const customers = new Map<
    string,
    { customerId: string; paidUsdCents: number; paymentCount: number }
  >();
  let unallocatedPaymentCount = 0;
  let unattributedPaymentCount = 0;
  for (const { policyId, payment } of result.obligations) {
    if (!payment) continue;
    if (!payment.date) {
      unallocatedPaymentCount += 1;
      if (referenceDate) continue;
    }
    if (payment.date && referenceDate && payment.date > referenceDate) continue;
    const customerId = customerByPolicy.get(policyId);
    if (!customerId) {
      unattributedPaymentCount += 1;
      continue;
    }
    const customer = customers.get(customerId) ?? { customerId, paidUsdCents: 0, paymentCount: 0 };
    customer.paidUsdCents += payment.usdCents;
    customer.paymentCount += 1;
    customers.set(customerId, customer);
  }
  const rows = [...customers.values()];
  const hasGaps =
    result.issues.some(({ affectsPayments }) => affectsPayments !== false) ||
    (referenceDate !== undefined && unallocatedPaymentCount > 0) ||
    unattributedPaymentCount > 0;
  return {
    customers: rows,
    verifiedUsdCents: rows.reduce((sum, row) => sum + row.paidUsdCents, 0),
    unallocatedPaymentCount,
    unattributedPaymentCount,
    status: coverageStatus(hasGaps, rows.length > 0),
  };
}
