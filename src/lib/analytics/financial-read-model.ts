import { summarizePaidCoverage } from "./paid-coverage.server.ts";
import {
  buildDocumentLineage,
  documentLineageId,
  type ApprovedPredecessor,
  type DocumentLineageSignal,
} from "./document-lineage.ts";
import { readBillingSchedule, projectNextBilling, type BillingCadence } from "./billing-schedule.ts";
import { summarizeCollectionPosition, type CollectionBounds } from "./collection-position.ts";
import { isCivilDate } from "./date-filter.ts";
import {
  reconcileObligations,
  type DocumentaryInstallment,
  type Reconciliation,
  type ReconciliationIssue,
  type VerifiedReplacement,
} from "./financial-reconciliation.ts";
import { deriveReconciledCollection } from "./reconciled-financial-metrics.ts";
import { summarizeInsuredPayments } from "./insured-metrics.server.ts";
import { canStillPay, type ReceiptCandidate } from "./receipt-forecast.ts";
import { fortalezaDateKey } from "../kpis/derive.ts";
import type { PolicyStatus } from "../policies/status.ts";
import { originalEmissionInstant, originalEmissionObservations } from "../excelsior/original-emission.ts";
import { buildPaymentTimeSeries, type PaymentTimeEvidence, type PaymentTimeSource } from "./payment-time.ts";

type ScheduleEvidence = {
  observation: ReturnType<typeof readBillingSchedule>;
  premium: number | null;
};

interface PolicySource {
  numero_apolice: string;
  proposta: unknown;
}

interface EndorsementSource extends PolicySource {
  numero_endosso: string;
  data_emissao_original?: string | null;
  data_emissao_documento?: string | null;
}

interface BillingSource {
  id: string;
  numero_apolice: string;
  numero_endosso: string;
  numero_parcela: string;
  status_pagamento: string;
  situacao_emissao: string;
  data_quitacao: string | null;
  data_vencimento: string | null;
  valor_total: string | number | null;
}

interface ForecastObligationEvidence {
  keys: string[];
  dueDate: string;
  issuanceDate: string | null;
  payment: { date: string | null; dueDate: string; usdCents: number } | null;
  paymentStatus: "open" | "settled" | "indeterminate";
  ineligible: boolean;
  remaining: { usdCents: number; estimated: boolean } | null;
}

interface ReceiptProjectionEvidence {
  obligations: ForecastObligationEvidence[];
  ineligiblePolicies: Set<string>;
  reconciliation: Reconciliation;
}

const privateForecastEvidence = new WeakMap<FinancialReadModel, ReceiptProjectionEvidence>();
const privateClosingPopulation = new WeakMap<FinancialReadModel, {
  key: string; dueDate: string; date: string; usdCents: number;
}[]>();

/** A identidade de obrigações fica vinculada à instância do servidor, fora dos agregados públicos. */
export function receiptProjectionEvidence(evidence: FinancialReadModel) {
  return privateForecastEvidence.get(evidence);
}

export function receiptClosingPopulation(evidence: FinancialReadModel) {
  return privateClosingPopulation.get(evidence);
}

const renewalKey = (policyId: string, start: string, cadence: string) =>
  `renewal:${policyId}:${start}:${cadence}`;

function object(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  return {};
}

const field = (value: unknown) => (typeof value === "string" ? value : null);
const installmentNumber = (value: unknown) =>
  String(value ?? "")
    .trim()
    .replace(/^0+(?=\d)/, "");

function singleInstallment(proposal: unknown): string | null {
  const installments = object(object(proposal).pagamento).parcelas;
  if (!Array.isArray(installments) || installments.length !== 1) return null;
  const installment = installmentNumber(object(installments[0]).numero_parcela);
  return /^[1-9]\d*$/.test(installment) ? installment : null;
}

function number(value: unknown): number | null {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^-?\d+(\.\d+)?$/.test(value.trim()))
  )
    return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function usdCents(value: number | null) {
  const amount = value === null ? null : Math.round(value * 100);
  return amount !== null && amount >= 0 && Number.isSafeInteger(amount) ? amount : null;
}

function installmentPremium(proposal: unknown, installment: string) {
  const raw = object(object(proposal).pagamento).parcelas;
  if (!Array.isArray(raw)) return null;
  const matches = raw
    .map(object)
    .filter((row) => installmentNumber(row.numero_parcela) === installment);
  if (matches.length !== 1 || !Array.isArray(matches[0]?.composicao_premio_parcela)) return null;
  const parts = (matches[0].composicao_premio_parcela as unknown[]).map(object);
  if (
    !parts.length ||
    parts.some(
      ({ moeda_premio, valor_premio }) =>
        field(moeda_premio)?.trim().toUpperCase() !== "USD" || number(valor_premio) === null,
    )
  )
    return null;
  return usdCents(parts.reduce((sum, part) => sum + (number(part.valor_premio) ?? 0), 0));
}

const statusKey = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

function paymentTimeSources(
  policies: readonly PolicySource[],
  endorsements: readonly EndorsementSource[],
  billing: readonly BillingSource[],
  records: readonly DocumentaryInstallment[],
  reconciliation: Reconciliation,
): PaymentTimeSource[] {
  const originals = new Map<string, string | null>();
  const policySource = new Map(policies.map(row => [row.numero_apolice, object(row.proposta)]));
  const issuances = new Map<string, string | null>();
  const cadences = new Map<string, Set<BillingCadence>>();
  for (const row of endorsements) {
    const documentId = documentLineageId(row.numero_apolice, row.numero_endosso);
    if (!documentId) continue;
    const raw = object(row.proposta);
    if (row.numero_endosso === "000000") {
      const observed = originalEmissionObservations(raw.data_emissao, policySource.get(row.numero_apolice)?.data_emissao);
      const original = originalEmissionInstant(row.data_emissao_original) ?? (observed.length === 1 ? observed[0]! : null);
      originals.set(row.numero_apolice, original);
      issuances.set(documentId, original);
      continue;
    }
    const type = ["A", "B", "C", "D"].find(key => raw[`endosso_${key}`]);
    if (!type) continue;
    const header = object(raw[`endosso_${type}`]);
    issuances.set(documentId, originalEmissionInstant(row.data_emissao_documento) ?? originalEmissionInstant(header.data_emissao));
    if (type !== "A") continue;
    const description = field(object(header.proposta_endosso_A).descricao_motivo_endosso);
    const frequency = /^fatura\s+(mensal|anual)\b/.exec(statusKey(description ?? ""))?.[1];
    if (frequency) {
      const declared = cadences.get(row.numero_apolice) ?? new Set<BillingCadence>();
      declared.add(frequency === "mensal" ? "monthly" : "annual");
      cadences.set(row.numero_apolice, declared);
    }
  }
  for (const [policyId, proposal] of policySource) {
    if (originals.has(policyId)) continue;
    const id = documentLineageId(policyId, "000000");
    const original = originalEmissionInstant(proposal.data_emissao);
    originals.set(policyId, original);
    if (id) issuances.set(id, original);
  }
  const byBillingId = new Map(billing.map(row => [row.id, row]));
  const byRecordId = new Map(records.map(row => [row.id, row]));
  const known = new Set<string>();
  const result: PaymentTimeSource[] = [];
  const sourceFor = (policyId: string) => {
    const declared = cadences.get(policyId);
    return { policyId, cadence: declared?.size === 1 ? [...declared][0]! : null,
      originalIssuance: originals.get(policyId) ?? null };
  };
  for (const obligation of reconciliation.obligations) {
    const { payment, policyId } = obligation;
    if (!payment) continue;
    for (const id of obligation.documentaryIds) known.add(id);
    const root = byRecordId.get(obligation.id);
    result.push({
      ...sourceFor(policyId),
      documentaryIssuance: root && !root.confirmedLineage ? issuances.get(root.documentId) ?? null : null,
      // A data civil da conciliação só autoriza o instante do mesmo documento de evidência.
      settlement: payment.date ? byBillingId.get(payment.evidenceId)?.data_quitacao ?? null : null,
      settlementDay: payment.date,
      verified: true,
      replacement: obligation.documentaryIds.length > 1 || root?.confirmedLineage,
    });
  }

  // Conta ocorrências em revisão uma vez por grupo documental conhecido, sem promovê-las a pagamentos.
  const roots = new Map<string, string>();
  function rootOf(id: string): string {
    let root = id;
    while (roots.has(root)) root = roots.get(root)!;
    if (root !== id) roots.set(id, root);
    return root;
  }
  for (const { affectsPayments, documentaryIds } of reconciliation.issues) {
    if (affectsPayments === false) continue;
    const first = documentaryIds[0];
    if (!first) continue;
    for (const id of documentaryIds.slice(1)) {
      const root = rootOf(id);
      const firstRoot = rootOf(first);
      if (firstRoot !== root) roots.set(root, firstRoot);
    }
  }
  const pending = new Map<string, BillingSource[]>();
  for (const row of billing) {
    if (known.has(row.id) || !statusKey(row.status_pagamento).startsWith("total")) continue;
    const key = rootOf(row.id);
    const items = pending.get(key) ?? [];
    items.push(row);
    pending.set(key, items);
  }
  for (const rows of pending.values()) {
    const dates = rows.map(row => row.data_quitacao && fortalezaDateKey(row.data_quitacao));
    const firstDate = dates.every(Boolean) ? dates.slice().sort()[0] ?? null : null;
    result.push({ ...sourceFor(rows[0]!.numero_apolice), documentaryIssuance: null,
      settlement: null, settlementDay: firstDate, verified: false });
  }
  return result;
}

function coveringMonths(asOf: string) {
  const date = new Date(`${asOf.slice(0, 7)}-01T00:00:00Z`);
  return [0, 1, 2].map((offset) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1))
      .toISOString()
      .slice(0, 7),
  );
}

// The portfolio snapshot may contain the latest invoice. Only the historical
// 000000 can establish the original period and validate its own premium.
function coverageEvidence(
  endorsements: readonly EndorsementSource[],
  byDocument: ReadonlyMap<string, readonly BillingSource[]>,
  asOf: string,
) {
  const sources = [...endorsements];
  const seen = new Set(endorsements.map(row => documentLineageId(row.numero_apolice, row.numero_endosso)));
  // An orphan payment is incomplete evidence. It cannot borrow the current proposal.
  for (const [id, rows] of byDocument) {
    const [row] = rows;
    if (row && !seen.has(id)) sources.push({ numero_apolice: row.numero_apolice,
      numero_endosso: row.numero_endosso, proposta: null });
  }
  return sources.flatMap(({ numero_apolice: policy, numero_endosso, proposta }) => {
    const id = documentLineageId(policy, numero_endosso);
    if (!id) return [];
    const original = id.endsWith(":000000");
    const raw = object(proposta);
    const cancellation = raw.endosso_C != null;
    const envelope = cancellation ? object(raw.endosso_C) : object(raw.endosso_A);
    const wrapper = object(cancellation ? envelope.proposta_endosso_C : envelope.proposta_endosso_A);
    const proposal = original ? raw : object(wrapper.proposta ?? wrapper);
    const target = field(wrapper.numero_endosso_cancelado ?? proposal.numero_endosso_cancelado);
    const rows = byDocument.get(id) ?? [];
    const [row] = rows;
    const installment = singleInstallment(proposal);
    const expected = installment && installmentPremium(proposal, installment);
    const date = row?.data_quitacao ? fortalezaDateKey(row.data_quitacao) : null;
    const observed = rows.some(item => statusKey(item.status_pagamento) === "total");
    const paid = Boolean(row && rows.length === 1 && observed &&
      statusKey(row.situacao_emissao) === "ativa" &&
      date && date <= asOf && installment && installmentNumber(row.numero_parcela) === installment &&
      typeof expected === "number" && usdCents(number(row.valor_total)) === expected);
    return [{
      id, policy, source: proposta, proposal, original, cancellation,
      target: target ? documentLineageId(policy, target) : null,
      replacement: wrapper.tipo_cancelamento === "SUBSTITUICAO", annulled: wrapper.tipo_cancelamento === "ANULACAO",
      reason: field(wrapper.motivo_endosso),
      description: field(wrapper.descricao_motivo_endosso) ?? "",
      observed, paid,
    }];
  });
}

/** Lê os payloads existentes. O resultado é agregado e pode ser retornado ao navegador. */
export function buildFinancialReadModel(
  policies: readonly PolicySource[],
  endorsements: readonly EndorsementSource[],
  billing: readonly BillingSource[],
  options: {
    asOf: string;
    thresholdDays: number;
    policyStatuses: ReadonlyMap<string, PolicyStatus>;
    approvedPredecessors?: ReadonlyMap<string, ApprovedPredecessor>;
    collectionBounds?: CollectionBounds;
    insuredByPolicy?: ReadonlyMap<string, string>;
    captureClosingPopulation?: boolean;
    onPaymentTimeEvidence?: (rows: PaymentTimeEvidence[]) => void;
  },
) {
  const { asOf, thresholdDays, policyStatuses } = options;
  const docs = new Map<string, { source: unknown; proposal: unknown; policy: string }>();
  const signals: DocumentLineageSignal[] = [];
  for (const { numero_apolice, proposta } of policies) {
    const id = documentLineageId(numero_apolice, "000000");
    if (!id) continue;
    docs.set(id, { source: proposta, proposal: proposta, policy: numero_apolice });
    signals.push({ policyNumber: numero_apolice, documentNumber: "000000", type: null });
  }
  for (const { numero_apolice, numero_endosso, proposta } of endorsements) {
    const raw = object(proposta);
    const id = documentLineageId(numero_apolice, numero_endosso);
    const type = ["A", "B", "C", "D"].find((key) => raw[`endosso_${key}`]);
    if (!type || !id) continue;
    const envelope = object(raw[`endosso_${type}`]);
    const wrapper = object(envelope[`proposta_endosso_${type}`]);
    const inner = object(wrapper.proposta);
    docs.set(id, {
      source: proposta,
      proposal: wrapper.proposta ?? wrapper,
      policy: numero_apolice,
    });
    const target = field(wrapper.numero_endosso_cancelado ?? inner.numero_endosso_cancelado);
    const signal = {
      policyNumber: numero_apolice,
      documentNumber: numero_endosso,
      type,
      description: field(wrapper.descricao_motivo_endosso ?? inner.descricao_motivo_endosso),
      cancelledDocumentNumber: target,
      cancellationType: field(wrapper.tipo_cancelamento ?? inner.tipo_cancelamento),
      approvedPredecessor: type === "A" ? options.approvedPredecessors?.get(id) : undefined,
    };
    signals.push(signal);
  }
  const lineage = buildDocumentLineage(signals);
  // An anulação addresses its structured target only. Reused text about
  // another replacement must not revoke that other period's verified link.
  const coverageLineage = buildDocumentLineage(signals.map(signal =>
    signal.type === "C" && signal.cancellationType === "ANULACAO" &&
    signal.cancelledDocumentNumber && documentLineageId(signal.policyNumber, signal.cancelledDocumentNumber)
      ? { ...signal, description: null }
      : signal,
  ));
  const { cancelled } = lineage;
  const replacements = new Set(lineage.edges.map(({ successorId }) => successorId));
  const byDocument = new Map<string, BillingSource[]>();
  for (const row of billing) {
    const key = documentLineageId(row.numero_apolice, row.numero_endosso);
    if (!key) continue;
    const rows = byDocument.get(key) ?? [];
    rows.push(row);
    byDocument.set(key, rows);
  }
  const links: VerifiedReplacement[] = [];
  const replaces = new Set<string>();
  const missingPredecessor = new Set<string>();
  const unlinked = new Set([...lineage.unresolved].filter(([id, reason]) =>
    reason === "missing-replacement" && cancelled.has(id)).map(([id]) => id));
  const disputed = new Set([...lineage.unresolved.keys()].filter((id) => !unlinked.has(id)));
  for (const { predecessorId, successorId } of lineage.edges) {
    const before = byDocument.get(predecessorId);
    const after = byDocument.get(successorId);
    const installment = singleInstallment(docs.get(predecessorId)?.proposal);
    const matchingInstallment =
      installment !== null &&
      installment === singleInstallment(docs.get(successorId)?.proposal) &&
      after?.length === 1 &&
      installment === installmentNumber(after[0]?.numero_parcela);
    if (
      matchingInstallment &&
      before?.length === 1 &&
      installment === installmentNumber(before[0]?.numero_parcela)
    ) {
      replaces.add(predecessorId);
      links.push({ from: before[0]!.id, to: after[0]!.id });
    } else if (matchingInstallment && !before?.length) {
      missingPredecessor.add(successorId);
    } else {
      disputed.add(predecessorId);
      disputed.add(successorId);
    }
  }

  const issues: ReconciliationIssue[] = [];
  const records: DocumentaryInstallment[] = [];
  for (const row of billing) {
    const id = documentLineageId(row.numero_apolice, row.numero_endosso);
    const installment = installmentNumber(row.numero_parcela);
    const rawAmount = usdCents(number(row.valor_total));
    const expected = installmentPremium(id ? docs.get(id)?.proposal : null, installment);
    const status = statusKey(row.status_pagamento);
    const settled = status.startsWith("total");
    const open = status.startsWith("abert") && !row.data_quitacao;
    const issuance = statusKey(row.situacao_emissao);
    const closed = issuance.startsWith("cancel") || Boolean(id && cancelled.has(id));
    const date = row.data_quitacao ? fortalezaDateKey(row.data_quitacao) : null;
    const reversal = /estorn|reemb|revers/.test(`${status} ${issuance}`);
    const unknownChain = Boolean(id && (disputed.has(id) || (open && missingPredecessor.has(id))));
    const replacedOpen = Boolean(id && replaces.has(id) && open && !reversal);
    const monetaryMismatch = rawAmount !== expected;
    if (
      !id ||
      unknownChain ||
      expected === null ||
      (monetaryMismatch && !replacedOpen) ||
      (!closed && !issuance.startsWith("ativ")) ||
      !isCivilDate(row.data_vencimento) ||
      (!settled && !open) ||
      (settled && ((row.data_quitacao && !date) || (date && date > asOf)))
    ) {
      issues.push({
        documentaryIds: [row.id],
        reason: "invalid-document",
        affectsOpen: !unknownChain && !reversal && (settled || closed) ? false : undefined,
        affectsPayments: open && !unknownChain && !reversal ? false : undefined,
      });
      continue;
    }
    if (monetaryMismatch) {
      // Uma versão aberta já substituída conserva seu estado, sem participar do saldo ou do caixa.
      issues.push({
        documentaryIds: [row.id],
        reason: "invalid-document",
        affectsOpen: false,
        affectsPayments: false,
      });
    }
    records.push({
      id: row.id,
      policyId: row.numero_apolice,
      documentId: id,
      installmentNumber: installment,
      disposition: replaces.has(id) || unlinked.has(id) ? "replaced" : closed ? "terminated" : "current",
      dueDate: row.data_vencimento,
      amountUsdCents: expected,
      hasReversal: reversal || undefined,
      payment: settled
        ? { date: missingPredecessor.has(id) ? null : date, usdCents: expected }
        : null,
      confirmedLineage: missingPredecessor.has(id) ? true : undefined,
    });
  }
  const reconciliation = reconcileObligations(records, links);
  reconciliation.issues.push(...issues);
  reconciliation.documentaryCount = billing.length;

  const cash = new Map<string, { date: string; usdCents: number; payments: number }>();
  let unallocated = 0;
  let accumulatedUsdCents = 0;
  const paidPolicies = new Set<string>();
  for (const { payment, policyId } of reconciliation.obligations) {
    if (!payment) continue;
    accumulatedUsdCents += payment.usdCents;
    paidPolicies.add(policyId);
    if (!payment.date) {
      unallocated += 1;
      continue;
    }
    const rollup = cash.get(payment.date) ?? { date: payment.date, usdCents: 0, payments: 0 };
    rollup.usdCents += payment.usdCents;
    rollup.payments += 1;
    cash.set(payment.date, rollup);
  }
  const paymentIssues = reconciliation.issues.filter(
    ({ affectsPayments }) => affectsPayments !== false,
  ).length;
  const remaining = new Set(reconciliation.issues.flatMap(({ documentaryIds }) => documentaryIds));

  const historyByPolicy = new Map<string, ScheduleEvidence[]>();
  for (const [documentId, doc] of docs) {
    if (cancelled.has(documentId) || disputed.has(documentId) || replaces.has(documentId)) continue;
    const rows = byDocument.get(documentId) ?? [];
    if (rows.length && rows.every((row) => statusKey(row.situacao_emissao).startsWith("cancel")))
      continue;
    const row = rows.length === 1 ? rows[0] : undefined;
    const history = historyByPolicy.get(doc.policy) ?? [];
    history.push({
      observation: readBillingSchedule(doc.source, row?.data_vencimento, {
        excludeFromLearning: replacements.has(documentId),
      }),
      premium: row ? installmentPremium(doc.proposal, installmentNumber(row.numero_parcela)) : null,
    });
    historyByPolicy.set(doc.policy, history);
  }
  const scheduled: Extract<ReceiptCandidate, { kind: "renewal" }>[] = [];
  const forecastPolicies = new Map<
    string,
    { status: PolicyStatus; canPay: boolean | null; canRenew: boolean | null }
  >();
  const agenda = new Map<
    string,
    {
      month: string;
      expectedPeriods: number;
      estimatedEmissions: number;
      estimatedDueDates: number;
    }
  >();
  let missingSchedulePolicies = 0;
  let missingRenewalValues = 0;
  for (const [policyId, status] of policyStatuses) {
    const canPay = canStillPay(status);
    const history = historyByPolicy.get(policyId) ?? [];
    const issued = history
      .filter(
        ({ observation }) =>
          observation.emissionDate &&
          observation.emissionDate <= asOf &&
          observation.period?.source === "description" &&
          !observation.excludeFromLearning,
      )
      .sort((a, b) =>
        b.observation.period!.endExclusive.localeCompare(a.observation.period!.endExclusive),
      );
    const [latest, preceding] = issued;
    const baseId = documentLineageId(policyId, "000000");
    const base = baseId ? docs.get(baseId)?.proposal : null;
    const baseInstallment = singleInstallment(base);
    const basePremium = baseInstallment ? installmentPremium(base, baseInstallment) : null;
    // Projetar preço somente quando a parcela contratual e os ciclos recentes concordam.
    const premium =
      basePremium !== null &&
      latest?.premium === basePremium &&
      preceding?.premium === basePremium &&
      latest.observation.period?.cadence === preceding.observation.period?.cadence &&
      latest.observation.period?.start === preceding.observation.period?.endExclusive
        ? basePremium
        : null;
    const expected =
      canPay === true
        ? projectNextBilling({
            history: history.map(({ observation }) => observation),
            asOf,
            premiumUsdCents: premium,
          })
        : null;
    if (canPay === true && !expected) missingSchedulePolicies += 1;
    forecastPolicies.set(policyId, {
      status,
      canPay,
      canRenew: expected ? true : canPay === false ? false : null,
    });
    if (!expected) continue;
    const month = expected.start.slice(0, 7);
    const bucket = agenda.get(month) ?? {
      month,
      expectedPeriods: 0,
      estimatedEmissions: 0,
      estimatedDueDates: 0,
    };
    bucket.expectedPeriods += 1;
    if (expected.emission?.date) bucket.estimatedEmissions += 1;
    if (expected.due?.date) bucket.estimatedDueDates += 1;
    agenda.set(month, bucket);
    if (expected.due && expected.premiumUsdCents !== null) {
      scheduled.push({
        id: renewalKey(policyId, expected.start, expected.cadence),
        kind: "renewal",
        policyId,
        cadence: expected.cadence,
        date: expected.due.date,
        amountUsdCents: expected.premiumUsdCents,
        status,
        canPay,
        canRenew: true,
      });
    } else {
      missingRenewalValues += 1;
    }
  }
  const months = [
    ...new Set([...coveringMonths(asOf), ...scheduled.map(({ date }) => date.slice(0, 7))]),
  ].sort();
  const projectionGaps = missingSchedulePolicies > 0 || missingRenewalValues > 0;
  const positions = months.map((month) =>
    deriveReconciledCollection(reconciliation, {
      referenceDate: asOf,
      month,
      thresholdDays,
      policies: forecastPolicies,
      renewals: scheduled,
    }),
  );
  const ageRanges = [0, 0, 0, 0];
  const {
    overdue,
    nonRecoverableCount,
    recoverableUsdCents,
    status: agingStatus,
  } = positions[0]!.aging;
  for (const { daysOverdue } of overdue) {
    ageRanges[daysOverdue < 10 ? 0 : daysOverdue < 30 ? 1 : daysOverdue < 60 ? 2 : 3]! += 1;
  }
  const result = {
    asOf,
    paymentTime: buildPaymentTimeSeries(
      paymentTimeSources(policies, endorsements, billing, records, reconciliation), asOf, options.onPaymentTimeEvidence,
    ),
    paidCoverage: summarizePaidCoverage(coverageEvidence(endorsements, byDocument, asOf), coverageLineage, policyStatuses, asOf),
    insuredPayments: options.insuredByPolicy
      ? summarizeInsuredPayments(reconciliation, options.insuredByPolicy, asOf)
      : undefined,
    collection: summarizeCollectionPosition(
      reconciliation,
      {
        referenceDate: asOf,
        thresholdDays,
        bounds: options.collectionBounds ?? { from: null, to: null },
      },
      overdue,
    ),
    receipts: {
      days: [...cash.values()].sort((a, b) => a.date.localeCompare(b.date)),
      accumulatedUsdCents,
      paidPolicies: paidPolicies.size,
      paymentIssues,
      unallocated,
      status: paymentIssues || unallocated ? (cash.size ? "partial" : "unavailable") : "complete",
    },
    forecast: {
      months: months.map((month, index) => {
        const { forecast } = positions[index]!;
        const eligible = forecast.items.filter(
          (row) => month === asOf.slice(0, 7) || !row.recovery,
        );
        const sum = (classification: "regular" | "risk") =>
          eligible.reduce(
            (total, row) =>
              total + (row.classification === classification ? row.amountUsdCents : 0),
            0,
          );
        const estimatedUsdCents = eligible.reduce(
          (total, row) =>
            row.kind === "renewal" &&
            (row.classification === "regular" || row.classification === "risk")
              ? total + row.amountUsdCents
              : total,
          0,
        );
        const verifiedAmount = eligible.some(
          ({ classification }) => classification === "regular" || classification === "risk",
        );
        const status =
          forecast.status === "unavailable" || (projectionGaps && !verifiedAmount)
            ? "unavailable"
            : projectionGaps
              ? "partial"
              : forecast.status;
        return {
          month,
          regularUsdCents: sum("regular"),
          atRiskUsdCents: sum("risk"),
          estimatedUsdCents,
          status,
        };
      }),
      agenda: [...agenda.values()].sort((a, b) => a.month.localeCompare(b.month)),
      missingSchedulePolicies,
      missingRenewalValues,
    },
    aging: { ranges: ageRanges, nonRecoverableCount, recoverableUsdCents, status: agingStatus },
    source: {
      billingRows: billing.length,
      verifiedLinks:
        reconciliation.obligations.reduce(
          (n, obligation) => n + obligation.documentaryIds.length - 1,
          0,
        ) + records.filter(({ confirmedLineage }) => confirmedLineage).length,
      unresolvedBillingRows: remaining.size,
    },
  } as const;

  const byId = new Map(records.map((record) => [record.id, record]));
  const current = new Map(positions[0]!.forecast.items.map((item) => [item.id, item]));
  const closing = new Map(options.captureClosingPopulation ?
    positions[1]!.forecast.items.filter((row) => !row.recovery && row.kind !== "renewal" &&
      (row.classification === "regular" || row.classification === "risk"))
      .map((item) => [item.id, item]) : []);
  const closingPopulation: NonNullable<ReturnType<typeof receiptClosingPopulation>> = [];
  if (options.captureClosingPopulation) {
    for (const item of positions[1]!.forecast.items) {
      if (item.kind === "renewal" && (item.classification === "regular" || item.classification === "risk")) {
        closingPopulation.push({ key: item.id, dueDate: item.date, date: item.date, usdCents: item.amountUsdCents });
      }
    }
  }
  const obligations: ForecastObligationEvidence[] = [];
  for (const obligation of reconciliation.obligations) {
    const { policyId, dueDate, payment, paymentStatus, terminated } = obligation;
    const keys: string[] = [];
    const periods = new Set<string>();
    for (const id of obligation.documentaryIds) {
      const documentary = byId.get(id);
      if (!documentary) continue;
      const { documentId, installmentNumber } = documentary;
      keys.push(`billing:${documentId}:${installmentNumber}`);
      const doc = docs.get(documentId);
      const observation = readBillingSchedule(doc?.source);
      if (
        observation.period?.source === "description" &&
        observation.emissionDate &&
        observation.emissionDate <= asOf &&
        singleInstallment(doc?.proposal) === installmentNumber
      ) {
        periods.add(renewalKey(policyId, observation.period.start, observation.period.cadence));
      }
    }
    if (periods.size === 1) keys.push(...periods);
    const closingCandidate = closing.get(obligation.id);
    if (closingCandidate && keys[0]) {
      closingPopulation.push({
        key: keys[0], dueDate, date: closingCandidate.date, usdCents: closingCandidate.amountUsdCents,
      });
    }
    const candidate = current.get(obligation.id);
    const paidDocument = payment ? byId.get(payment.evidenceId) : undefined;
    const baseId = documentLineageId(policyId, "000000");
    const issuanceDate = readBillingSchedule(baseId ? docs.get(baseId)?.source : null).emissionDate;
    obligations.push({
      keys,
      dueDate,
      issuanceDate,
      payment:
        payment && paidDocument
          ? { date: payment.date, dueDate: paidDocument.dueDate, usdCents: payment.usdCents }
          : null,
      paymentStatus,
      ineligible: terminated || canStillPay(policyStatuses.get(policyId)) === false,
      remaining:
        candidate?.classification === "regular" || candidate?.classification === "risk"
          ? { usdCents: candidate.amountUsdCents, estimated: false }
          : null,
    });
  }
  for (const candidate of current.values()) {
    if (candidate.kind !== "renewal") continue;
    obligations.push({
      keys: [candidate.id],
      dueDate: candidate.date,
      issuanceDate: null,
      payment: null,
      paymentStatus: "open",
      ineligible: candidate.classification === "excluded",
      remaining:
        candidate.classification === "regular" || candidate.classification === "risk"
          ? { usdCents: candidate.amountUsdCents, estimated: true }
          : null,
    });
  }
  privateForecastEvidence.set(result, {
    obligations,
    reconciliation,
    ineligiblePolicies: new Set(
      [...policyStatuses].filter(([, status]) => canStillPay(status) === false).map(([id]) => id),
    ),
  });
  if (options.captureClosingPopulation) privateClosingPopulation.set(result, closingPopulation);
  return result;
}

export type FinancialReadModel = ReturnType<typeof buildFinancialReadModel>;
