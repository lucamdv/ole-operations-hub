import { isCivilDate } from "./date-filter.ts";
import type { Reconciliation } from "./financial-reconciliation.ts";
import { deriveRealizedLtv } from "./reconciled-financial-metrics.ts";
import type { PolicyStatus } from "../policies/status.ts";

export function summarizeInsuredPayments(
  result: Reconciliation,
  insuredByPolicy: ReadonlyMap<string, string>,
  referenceDate: string,
) {
  const eligible = {
    ...result,
    obligations: result.obligations.filter(({ payment }) => !payment?.date || payment.date <= referenceDate),
  };
  const ltv = deriveRealizedLtv(eligible, insuredByPolicy);
  const dates = new Map<string, string>();
  const undated = new Set<string>();
  for (const { policyId, payment } of eligible.obligations) {
    const insured = insuredByPolicy.get(policyId);
    if (!insured || !payment) continue;
    if (!isCivilDate(payment.date)) {
      undated.add(insured);
      continue;
    }
    const previous = dates.get(insured);
    if (!previous || payment.date < previous) dates.set(insured, payment.date);
  }
  const byDay = new Map<string, number>();
  for (const [insured, date] of dates) {
    if (undated.has(insured)) continue;
    byDay.set(date, (byDay.get(date) ?? 0) + 1);
  }
  return {
    ltv: {
      totalUsdCents: ltv.verifiedUsdCents,
      insuredCount: ltv.customers.length,
      paymentCount: ltv.customers.reduce((sum, insured) => sum + insured.paymentCount, 0),
      unallocatedPaymentCount: ltv.unallocatedPaymentCount,
      unattributedPaymentCount: ltv.unattributedPaymentCount,
      paymentIssues: result.issues.filter(issue => issue.affectsPayments !== false).length,
      status: ltv.status,
    },
    acquisitions: {
      days: [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, insuredCount]) => ({ date, insuredCount })),
      undatedInsuredCount: undated.size,
    },
  };
}

export function summarizeInsuredRisk(
  statuses: ReadonlyMap<string, PolicyStatus>,
  insuredByPolicy: ReadonlyMap<string, string>,
) {
  const risk = new Map<string, number>();
  let policiesWithoutIdentity = 0;
  for (const [policy, status] of statuses) {
    if (status === "SUSPENSA" || status === "CANCELADA") continue;
    const insured = insuredByPolicy.get(policy);
    if (!insured) {
      policiesWithoutIdentity++;
      continue;
    }
    const score = status === "INADIMPLENTE" ? 2 : status === "ATRASADA" ? 1 : 0;
    risk.set(insured, Math.max(risk.get(insured) ?? 0, score));
  }
  const counts = [0, 0, 0];
  for (const score of risk.values()) counts[score]!++;
  return { regular: counts[0]!, late: counts[1]!, preSuspension: counts[2]!, policiesWithoutIdentity };
}
