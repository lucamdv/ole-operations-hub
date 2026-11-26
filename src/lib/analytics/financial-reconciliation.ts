import { isCivilDate } from "./date-filter.ts";

export interface DocumentaryInstallment {
  id: string;
  policyId: string;
  documentId: string;
  installmentNumber: string;
  disposition: "current" | "replaced" | "terminated" | "unknown";
  dueDate: string;
  amountUsdCents: number;
  payment: { date: string; usdCents: number } | null;
  hasReversal?: boolean;
}

export interface VerifiedReplacement {
  from: string;
  to: string;
}

type IssueReason =
  | "invalid-document"
  | "invalid-replacement"
  | "unlinked-replacement"
  | "duplicate-current"
  | "ambiguous-payment"
  | "payment-conflict"
  | "reversal-evidence";

interface ReconciliationIssue {
  documentaryIds: string[];
  reason: IssueReason;
}

interface ReconciledPayment {
  evidenceId: string;
  date: string;
  usdCents: number;
}

interface Obligation {
  id: string;
  policyId: string;
  documentaryIds: string[];
  currentDocumentaryId: string;
  dueDate: string;
  amountUsdCents: number;
  terminated: boolean;
  payment: ReconciledPayment | null;
}

export interface Reconciliation {
  obligations: Obligation[];
  issues: ReconciliationIssue[];
  documentaryCount: number;
}

function validAmount(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

function validDocument(row: DocumentaryInstallment) {
  return (
    row.disposition !== "unknown" &&
    row.id &&
    row.policyId &&
    row.documentId &&
    /^\d+$/.test(row.installmentNumber) &&
    /[1-9]/.test(row.installmentNumber) &&
    isCivilDate(row.dueDate) &&
    validAmount(row.amountUsdCents) &&
    (!row.payment || (isCivilDate(row.payment.date) && validAmount(row.payment.usdCents)))
  );
}

/** Os elos de substituição são evidências de origem já validadas pelo leitor. */
export function reconcileObligations(
  records: readonly DocumentaryInstallment[],
  links: readonly VerifiedReplacement[],
): Reconciliation {
  const obligations: Obligation[] = [];
  const issues: ReconciliationIssue[] = [];
  const byId = new Map<string, DocumentaryInstallment>();
  const physicalKeys = new Map<string, string>();
  const flags = new Map<string, IssueReason>();
  const bySlot = new Map<string, DocumentaryInstallment[]>();
  for (const row of records) {
    if (byId.has(row.id) || !validDocument(row)) flags.set(row.id, "invalid-document");
    byId.set(row.id, row);
    const installment = row.installmentNumber.replace(/^0+(?=\d)/, "");
    const physicalKey = JSON.stringify([row.policyId, row.documentId, installment]);
    const duplicate = physicalKeys.get(physicalKey);
    if (duplicate !== undefined) {
      flags.set(duplicate, "invalid-document");
      flags.set(row.id, "invalid-document");
    }
    physicalKeys.set(physicalKey, row.id);
    const slot = JSON.stringify([row.policyId, installment, row.dueDate]);
    const group = bySlot.get(slot) ?? [];
    group.push(row);
    bySlot.set(slot, group);
  }

  const next = new Map<string, string>();
  const previous = new Map<string, string>();
  for (const { from, to } of links) {
    const oldRow = byId.get(from);
    const newRow = byId.get(to);
    const conflict =
      (next.has(from) && next.get(from) !== to) || (previous.has(to) && previous.get(to) !== from);
    if (
      !oldRow ||
      !newRow ||
      oldRow.disposition !== "replaced" ||
      !validDocument(oldRow) ||
      !validDocument(newRow) ||
      from === to ||
      oldRow.policyId !== newRow.policyId ||
      oldRow.documentId === newRow.documentId ||
      conflict
    ) {
      if (oldRow) flags.set(from, "invalid-replacement");
      if (newRow) flags.set(to, "invalid-replacement");
      if (!oldRow && !newRow) issues.push({ documentaryIds: [], reason: "invalid-replacement" });
      continue;
    }
    next.set(from, to);
    previous.set(to, from);
  }

  const rootsByRecord = new Map<string, string>();
  const chains = new Map<DocumentaryInstallment, DocumentaryInstallment[]>();
  for (const root of byId.values()) {
    if (previous.has(root.id)) continue;
    const chain: DocumentaryInstallment[] = [];
    let row: DocumentaryInstallment | undefined = root;
    while (row && !rootsByRecord.has(row.id)) {
      chain.push(row);
      rootsByRecord.set(row.id, root.id);
      const successor = next.get(row.id);
      row = successor === undefined ? undefined : byId.get(successor);
    }
    chains.set(root, chain);
  }

  for (const group of bySlot.values()) {
    const current = group.filter((row) => row.disposition === "current");
    if (current.length > 1) {
      for (const row of current) if (!flags.has(row.id)) flags.set(row.id, "duplicate-current");
    }
    const unlinkedPaid = group.some(
      (row) => row.disposition === "replaced" && row.payment && !next.has(row.id),
    );
    if (unlinkedPaid) {
      for (const row of current) {
        if (!flags.has(row.id)) flags.set(row.id, "ambiguous-payment");
      }
    }
    const paymentEvidence = group.filter((row) => row.payment);
    const paidChains = new Set(paymentEvidence.map((row) => rootsByRecord.get(row.id) ?? row.id));
    if (paidChains.size > 1) {
      for (const row of paymentEvidence)
        if (!flags.has(row.id)) flags.set(row.id, "ambiguous-payment");
    }
  }

  for (const [root, chain] of chains) {
    const terminal = chain.at(-1)!;
    const documentaryIds = chain.map((record) => record.id);
    let reason = documentaryIds.map((id) => flags.get(id)).find((flag) => flag !== undefined);
    if (terminal.disposition === "replaced") reason ??= "unlinked-replacement";
    if (chain.some((record) => record.hasReversal)) reason ??= "reversal-evidence";
    let payment: ReconciledPayment | null = null;
    for (const evidence of chain) {
      if (
        payment &&
        (evidence.amountUsdCents !== payment.usdCents ||
          evidence.payment?.date !== payment.date ||
          evidence.payment.usdCents !== payment.usdCents)
      ) {
        reason ??= "payment-conflict";
      }
      if (evidence.payment && !payment) payment = { evidenceId: evidence.id, ...evidence.payment };
    }
    if (reason) {
      issues.push({ documentaryIds, reason });
      continue;
    }
    obligations.push({
      id: root.id,
      policyId: root.policyId,
      documentaryIds,
      currentDocumentaryId: terminal.id,
      dueDate: terminal.dueDate,
      amountUsdCents: terminal.amountUsdCents,
      terminated: terminal.disposition === "terminated",
      payment,
    });
  }
  for (const id of byId.keys()) {
    if (!rootsByRecord.has(id))
      issues.push({ documentaryIds: [id], reason: "invalid-replacement" });
  }
  return { obligations, issues, documentaryCount: records.length };
}

export function receiptsInMonth(result: Reconciliation, month: string) {
  const receipts = result.obligations.flatMap(({ id, payment }) =>
    payment?.date.slice(0, 7) === month ? [{ obligationId: id, ...payment }] : [],
  );
  return {
    receipts,
    verifiedUsdCents: receipts.reduce((sum, row) => sum + row.usdCents, 0),
    status:
      result.issues.length === 0 ? "complete" : receipts.length > 0 ? "partial" : "unavailable",
    documentaryCount: result.documentaryCount,
    unresolvedDocumentaryCount:
      result.documentaryCount -
      result.obligations.reduce((sum, obligation) => sum + obligation.documentaryIds.length, 0),
  } as const;
}
