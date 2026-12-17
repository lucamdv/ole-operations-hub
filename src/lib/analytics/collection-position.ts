import { withinRange } from "./date-filter.ts";
import type { Reconciliation } from "./financial-reconciliation.ts";

const stageOrder = ["settled", "upcoming", "late", "delinquent"] as const;
type Stage = (typeof stageOrder)[number];
type Coverage = "complete" | "partial" | "unavailable";
export type CollectionBounds = { from: string | null; to: string | null };

const emptyBucket = () => ({ obligations: 0, contracts: 0, usdCents: 0 });
const coverage = (gaps: boolean, verified: boolean): Coverage =>
  gaps ? (verified ? "partial" : "unavailable") : "complete";

export function summarizeCollectionPosition(
  result: Reconciliation,
  options: { referenceDate: string; thresholdDays: number; bounds: CollectionBounds },
  overdueEligibility: readonly { obligationId: string; canPay: boolean | null }[],
) {
  const { referenceDate, thresholdDays, bounds } = options;
  const reference = Date.parse(referenceDate);
  const stages = {
    upcoming: emptyBucket(),
    late: emptyBucket(),
    delinquent: emptyBucket(),
    settled: emptyBucket(),
  };
  const bands = Array.from({ length: 4 }, emptyBucket);
  const contractStages = new Map<string, Stage>();
  const contractBands = new Map<string, number>();
  const eligibility = new Map(
    overdueEligibility.map(({ obligationId, canPay }) => [obligationId, canPay]),
  );
  let recoverableUsdCents = 0;
  let nonRecoverableCount = 0;
  let eligibilityGaps = 0;
  for (const obligation of result.obligations) {
    if (
      obligation.terminated ||
      obligation.paymentStatus === "indeterminate" ||
      !withinRange(obligation.dueDate, bounds)
    )
      continue;
    const daysOverdue = (reference - Date.parse(obligation.dueDate)) / 86_400_000;
    const stage = obligation.payment
      ? "settled"
      : daysOverdue <= 0
        ? "upcoming"
        : daysOverdue >= thresholdDays
          ? "delinquent"
          : "late";
    stages[stage].obligations++;
    stages[stage].usdCents += obligation.payment?.usdCents ?? obligation.amountUsdCents;
    const previous = contractStages.get(obligation.policyId);
    if (previous === undefined || stageOrder.indexOf(stage) > stageOrder.indexOf(previous)) {
      contractStages.set(obligation.policyId, stage);
    }
    if (stage !== "late" && stage !== "delinquent") continue;
    const band = daysOverdue < 10 ? 0 : daysOverdue < 30 ? 1 : daysOverdue < 60 ? 2 : 3;
    const bucket = bands[band]!;
    bucket.obligations++;
    bucket.usdCents += obligation.amountUsdCents;
    contractBands.set(
      obligation.policyId,
      Math.max(band, contractBands.get(obligation.policyId) ?? 0),
    );
    const canPay = eligibility.get(obligation.id);
    if (canPay === true) recoverableUsdCents += obligation.amountUsdCents;
    else if (canPay === false) nonRecoverableCount++;
    else eligibilityGaps++;
  }
  for (const stage of contractStages.values()) stages[stage].contracts++;
  for (const band of contractBands.values()) bands[band]!.contracts++;
  // A lacuna sem vencimento verificável pode afetar qualquer recorte.
  const unresolved = result.issues.filter(
    ({ affectsOpen, affectsPayments }) => affectsOpen !== false || affectsPayments !== false,
  ).length;
  const openIssues = result.issues.filter(({ affectsOpen }) => affectsOpen !== false).length;
  const overdueCount = bands.reduce((sum, { obligations }) => sum + obligations, 0);
  return {
    referenceDate,
    thresholdDays,
    funnel: { stages, unresolved, status: coverage(unresolved > 0, contractStages.size > 0) },
    aging: {
      bands,
      openIssues,
      eligibilityGaps,
      recoverableUsdCents,
      nonRecoverableCount,
      status: coverage(openIssues > 0, overdueCount > 0),
      recoverableStatus: coverage(
        openIssues > 0 || eligibilityGaps > 0,
        overdueCount > eligibilityGaps,
      ),
    },
  };
}

export type CollectionPositionSummary = ReturnType<typeof summarizeCollectionPosition>;
