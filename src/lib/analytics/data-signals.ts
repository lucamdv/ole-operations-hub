type Evidence = {
  aging: { recoverableUsdCents: number; status: string };
  receipts: { unallocated: number; paymentIssues: number };
};

type DataSignal =
  | { kind: "balance"; usdCents: number; coverage: "complete" | "partial" }
  | { kind: "cash"; unallocated: number; paymentIssues: number };

export function analyticsDataSignals(evidence: Evidence | undefined): DataSignal[] {
  if (!evidence) return [];
  const { aging, receipts } = evidence;
  const signals: DataSignal[] = [];
  if (
    (aging.status === "complete" || aging.status === "partial") &&
    aging.recoverableUsdCents > 0
  ) {
    signals.push({ kind: "balance", usdCents: aging.recoverableUsdCents, coverage: aging.status });
  }
  if (receipts.unallocated > 0 || receipts.paymentIssues > 0) {
    signals.push({
      kind: "cash",
      unallocated: receipts.unallocated,
      paymentIssues: receipts.paymentIssues,
    });
  }
  return signals;
}
