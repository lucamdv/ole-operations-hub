import { isCivilDate } from "./date-filter.ts";
import type { Reconciliation } from "./financial-reconciliation.ts";
import { deriveRealizedLtv } from "./reconciled-financial-metrics.ts";
import type { PolicyStatus } from "../policies/status.ts";

const LTV_BAND_LIMITS = [25_000, 50_000, 100_000, 250_000];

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
  const paymentMonths = new Map<string, Set<string>>();
  const undated = new Set<string>();
  const byMonth = new Map<string, { usdCents: number; paymentCount: number }>();
  for (const { policyId, payment } of eligible.obligations) {
    const insured = insuredByPolicy.get(policyId);
    if (!insured || !payment) continue;
    if (!isCivilDate(payment.date)) {
      undated.add(insured);
      continue;
    }
    const month = payment.date.slice(0, 7);
    const observed = paymentMonths.get(insured) ?? new Set<string>();
    observed.add(month);
    paymentMonths.set(insured, observed);
    const monthly = byMonth.get(month) ?? { usdCents: 0, paymentCount: 0 };
    monthly.usdCents += payment.usdCents;
    monthly.paymentCount++;
    byMonth.set(month, monthly);
    const previous = dates.get(insured);
    if (!previous || payment.date < previous) dates.set(insured, payment.date);
  }
  const byDay = new Map<string, number>();
  const activityByDay = new Map<string, Map<string, number>>();
  for (const [insured, date] of dates) {
    if (undated.has(insured)) continue;
    byDay.set(date, (byDay.get(date) ?? 0) + 1);
    const activity = activityByDay.get(date) ?? new Map<string, number>();
    for (const month of paymentMonths.get(insured) ?? []) {
      activity.set(month, (activity.get(month) ?? 0) + 1);
    }
    activityByDay.set(date, activity);
  }
  const bands = [...LTV_BAND_LIMITS, null].map((upperCents, index) => ({
    lowerCents: LTV_BAND_LIMITS[index - 1] ?? 0,
    upperCents,
    insuredCount: 0,
    usdCents: 0,
  }));
  for (const { paidUsdCents } of ltv.customers) {
    const band = bands.find(({ upperCents }) => upperCents === null || paidUsdCents < upperCents)!;
    band.insuredCount++;
    band.usdCents += paidUsdCents;
  }
  let accumulatedUsdCents = 0;
  const monthly = [...byMonth].sort(([a], [b]) => a.localeCompare(b)).map(([month, totals]) => {
    accumulatedUsdCents += totals.usdCents;
    return { month, ...totals, accumulatedUsdCents };
  });
  return {
    ltv: {
      totalUsdCents: ltv.verifiedUsdCents,
      insuredCount: ltv.customers.length,
      paymentCount: ltv.customers.reduce((sum, insured) => sum + insured.paymentCount, 0),
      unallocatedPaymentCount: ltv.unallocatedPaymentCount,
      unattributedPaymentCount: ltv.unattributedPaymentCount,
      paymentIssues: result.issues.filter(issue => issue.affectsPayments !== false).length,
      status: ltv.status === "complete" && ltv.unallocatedPaymentCount > 0 ? "partial" as const : ltv.status,
      bands,
      monthly,
    },
    acquisitions: {
      days: [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, insuredCount]) => ({ date, insuredCount })),
      activity: [...activityByDay].sort(([a], [b]) => a.localeCompare(b)).flatMap(([date, months]) =>
        [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, insuredCount]) => ({ date, month, insuredCount }))),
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
