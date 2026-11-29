import { isCivilDate } from "./date-filter.ts";

export interface DocumentaryInstallment {
  id: string;
  policyId: string;
  documentId: string;
  installmentNumber: string;
  disposition: "current" | "replaced" | "terminated" | "unknown";
  dueDate: string;
  amountUsdCents: number;
  /** Data registrada no documento e identidade da quitação comprovada na fonte. */
  payment: { date: string | null; usdCents: number; identity?: string } | null;
  hasReversal?: boolean;
  /** Elo documental comprovado quando a cobrança antecessora não está disponível. */
  confirmedLineage?: true;
}

export interface VerifiedReplacement {
  from: string;
  to: string;
  /** Evidência independente de que o elo também transferiu a mesma quitação. */
  paymentTransfer?: true;
}

type IssueReason =
  | "invalid-document"
  | "invalid-replacement"
  | "unlinked-replacement"
  | "duplicate-current"
  | "ambiguous-payment"
  | "payment-conflict"
  | "reversal-evidence";

export interface ReconciliationIssue {
  documentaryIds: string[];
  reason: IssueReason;
  affectsOpen?: false;
  affectsPayments?: false;
}

interface ReconciledPayment {
  evidenceId: string;
  date: string | null;
  usdCents: number;
  identity?: string;
}

export interface Obligation {
  id: string;
  policyId: string;
  documentaryIds: string[];
  currentDocumentaryId: string | null;
  dueDate: string;
  amountUsdCents: number;
  terminated: boolean;
  payment: ReconciledPayment | null;
  paymentStatus: "open" | "settled" | "indeterminate";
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
    (!row.payment ||
      ((row.payment.date === null || isCivilDate(row.payment.date)) &&
        validAmount(row.payment.usdCents) &&
        (row.payment.identity === undefined || row.payment.identity.trim().length > 0)))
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
  const transfers = new Set<string>();
  for (const { from, to, paymentTransfer } of links) {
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
    if (paymentTransfer) transfers.add(to);
  }

  const rootsByRecord = new Map<string, string>();
  const chains = new Map<DocumentaryInstallment, DocumentaryInstallment[]>();
  const verifiedRoots = new Set<string>();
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
    if (chain.length > 1 || root.confirmedLineage) verifiedRoots.add(root.id);
  }

  const overlappingPaidRoots: Set<string>[] = [];
  // Uma cadeia sem sucessor pode comprovar caixa sem apontar a obrigação vigente.
  const unlinkedRoots = new Set([...chains].filter(([, chain]) =>
    chain.at(-1)?.disposition === "replaced").map(([root]) => root.id));
  const paymentsByAmount = new Map<string, DocumentaryInstallment[]>();
  const paymentKey = (row: DocumentaryInstallment) => JSON.stringify([row.policyId, row.payment?.usdCents]);
  for (const row of records) {
    if (!row.payment) continue;
    const key = paymentKey(row);
    const matches = paymentsByAmount.get(key) ?? [];
    matches.push(row);
    paymentsByAmount.set(key, matches);
  }
  for (const group of bySlot.values()) {
    const current = group.filter((row) => row.disposition === "current");
    if (
      current.length > 1 &&
      current.some((row) => !verifiedRoots.has(rootsByRecord.get(row.id) ?? row.id))
    ) {
      for (const row of current) if (!flags.has(row.id)) flags.set(row.id, "duplicate-current");
    }
    const unlinkedPaid = group.some(
      (row) => row.disposition === "replaced" && row.payment && !next.has(row.id),
    );
    if (unlinkedPaid) {
      for (const row of current.filter((candidate) => !candidate.payment)) {
        if (!flags.has(row.id)) flags.set(row.id, "ambiguous-payment");
      }
    }
    const paymentEvidence = group.filter((row) => row.payment);
    const paidChains = new Set(
      paymentEvidence.map((row) => rootsByRecord.get(row.id) ?? row.id).filter((id) => !unlinkedRoots.has(id)),
    );
    if (paidChains.size > 1) overlappingPaidRoots.push(paidChains);
  }

  for (const [root, chain] of chains) {
    const terminal = chain.at(-1)!;
    const documentaryIds = chain.map((record) => record.id);
    const reason = documentaryIds.map((id) => flags.get(id)).find((flag) => flag !== undefined);
    let payment: ReconciledPayment | null = null;
    let paymentReason: IssueReason | undefined = chain.some((record) => record.hasReversal)
      ? "reversal-evidence"
      : undefined;
    for (const evidence of chain) {
      const observed = evidence.payment;
      const identity = observed?.identity?.trim();
      if (observed && observed.usdCents !== evidence.amountUsdCents) {
        paymentReason ??= "payment-conflict";
      }
      if (payment) {
        const sameIdentity = identity !== undefined && payment.identity === identity;
        const identityConflict = identity && payment.identity && !sameIdentity;
        if (
          !observed ||
          evidence.amountUsdCents !== payment.usdCents ||
          observed.usdCents !== payment.usdCents ||
          identityConflict
        ) {
          paymentReason ??= "payment-conflict";
        }
        if (!payment.identity && identity) payment.identity = identity;
      } else if (observed) {
        payment = {
          evidenceId: evidence.id,
          date: transfers.has(evidence.id) ? null : observed.date,
          usdCents: observed.usdCents,
          identity,
        };
      } else if (transfers.has(evidence.id)) {
        paymentReason ??= "payment-conflict";
      }
    }
    if (reason) {
      issues.push({ documentaryIds, reason });
      continue;
    }
    const unlinked = unlinkedRoots.has(root.id);
    if (unlinked) {
      const source = payment ? byId.get(payment.evidenceId) : undefined;
      // O vencimento pode mudar entre versões. A coincidência de valor só abre revisão.
      const potentialTransfer = source && paymentsByAmount.get(paymentKey(source))?.some((other) =>
        rootsByRecord.get(other.id) !== root.id &&
        (!payment?.identity || !other.payment?.identity || payment.identity === other.payment.identity.trim()),
      );
      const verified = !!payment && !paymentReason && !potentialTransfer;
      issues.push({
        documentaryIds, reason: paymentReason ?? "unlinked-replacement",
        ...(verified ? { affectsOpen: false, affectsPayments: false } as const : {}),
      });
      if (!verified) continue;
    }
    if (paymentReason) {
      issues.push({
        documentaryIds,
        reason: paymentReason,
        affectsOpen:
          terminal.payment !== null || terminal.disposition === "terminated" ? false : undefined,
      });
    }
    obligations.push({
      id: root.id,
      policyId: root.policyId,
      documentaryIds,
      currentDocumentaryId: unlinked ? null : terminal.id,
      dueDate: terminal.dueDate,
      amountUsdCents: terminal.amountUsdCents,
      terminated: unlinked || terminal.disposition === "terminated",
      payment: paymentReason ? null : payment,
      paymentStatus: paymentReason ? "indeterminate" : payment ? "settled" : "open",
    });
  }

  const obligationsById = new Map(obligations.map((obligation) => [obligation.id, obligation]));
  const ambiguous = new Set<string>();
  const paymentOwners = new Map<string, string>();
  for (const record of records) {
    const identity = record.payment?.identity?.trim();
    if (!identity) continue;
    const root = rootsByRecord.get(record.id) ?? record.id;
    const previousOwner = paymentOwners.get(identity);
    if (previousOwner !== undefined && previousOwner !== root) {
      ambiguous.add(previousOwner);
      ambiguous.add(root);
    }
    paymentOwners.set(identity, root);
  }
  for (const roots of overlappingPaidRoots) {
    if ([...roots].every((id) => verifiedRoots.has(id) && obligationsById.has(id))) continue;
    const identities = new Set([...roots].map((id) => obligationsById.get(id)?.payment?.identity));
    if (identities.has(undefined) || identities.size !== roots.size) {
      for (const id of roots) ambiguous.add(id);
    }
  }
  for (const id of ambiguous) {
    const obligation = obligationsById.get(id);
    if (!obligation || obligation.paymentStatus === "indeterminate") continue;
    obligation.payment = null;
    obligation.paymentStatus = "indeterminate";
    issues.push({
      documentaryIds: obligation.documentaryIds,
      reason: "ambiguous-payment",
      affectsOpen: false,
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
    payment?.date?.slice(0, 7) === month ? [{ obligationId: id, ...payment }] : [],
  );
  const unallocatedPaymentCount = result.obligations.filter(
    ({ payment }) => payment?.date === null,
  ).length;
  const hasGaps =
    result.issues.some(({ affectsPayments }) => affectsPayments !== false) ||
    unallocatedPaymentCount > 0;
  return {
    receipts,
    verifiedUsdCents: receipts.reduce((sum, row) => sum + row.usdCents, 0),
    status: !hasGaps ? "complete" : receipts.length > 0 ? "partial" : "unavailable",
    unallocatedPaymentCount,
    documentaryCount: result.documentaryCount,
    unresolvedDocumentaryCount:
      result.documentaryCount -
      result.obligations.reduce(
        (sum, obligation) =>
          sum +
          (obligation.paymentStatus === "indeterminate" ? 0 : obligation.documentaryIds.length),
        0,
      ),
  } as const;
}
