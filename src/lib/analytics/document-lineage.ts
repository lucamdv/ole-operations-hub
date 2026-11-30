import { policyDocumentSequence } from "../policies/status.ts";

export type ApprovedPredecessor = string | { predecessorNumber: string; cancellationNumber: string };

export interface DocumentLineageSignal {
  policyNumber: string;
  documentNumber: string | null | undefined;
  type: string | null | undefined;
  description?: string | null;
  cancelledDocumentNumber?: string | null;
  cancellationType?: string | null;
  /** Referência do A confirmada pelo Product Owner e provida no servidor. */
  approvedPredecessor?: ApprovedPredecessor;
}

export interface DocumentReplacementEdge {
  predecessorId: string;
  successorId: string;
  cancellationId: string;
}

export type DocumentLineageIssue =
  "missing-replacement" | "missing-cancellation" | "invalid-reference" | "conflicting-evidence";

export interface DocumentLineage {
  edges: DocumentReplacementEdge[];
  cancelled: Set<string>;
  unresolved: Map<string, DocumentLineageIssue>;
}

interface DocumentEvidence {
  sequence: string;
  types: Set<string>;
  signals: DocumentLineageSignal[];
}

interface CancellationEvidence {
  id: string;
  sequence: string;
  replacement: boolean;
  conflict: boolean;
}

const ISSUE_PRIORITY: Record<DocumentLineageIssue, number> = {
  "missing-replacement": 0,
  "missing-cancellation": 1,
  "invalid-reference": 2,
  "conflicting-evidence": 3,
};

const REPLACEMENT_CLAUSE = /\bSUBSTITUINDO O DOCUMENTO\b/g;
const CANCELLATION_CLAUSE = /\bCANCELA OS EFEITOS (?:DO [A-Z]+ )?DO DOCUMENTO\b/g;
const FIRST_REFERENCE = /^\s+(?:N(?:UMERO)?[.º°O]*\s*)?[:#-]?\s*(\d+)\b(?![./-]\d)/;
const ADDITIONAL_REFERENCE = /^\s*(?:[,;]|E\b|OU\b)\s*(?:N(?:UMERO)?[.º°O]*\s*)?(\d+)\b(?![./-]\d)/;
const TERMINATION_REASON = /\b(?:INADIMPLENCIA|FALTA DE PAGAMENTO|RESILICAO|RESCISAO|SUSPENSAO)\b/;

function normalize(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

/** A complete document number is accepted only for the same policy prefix. */
export function documentLineageId(
  policyNumber: string,
  documentNumber: string | null | undefined,
): string | null {
  const number = policyNumber.trim();
  if (!number || number.includes(":")) return null;
  const base = /^\d{30}$/.test(number) ? number.slice(0, -6) : number;
  const fullPolicyNumber = /^\d{24}$/.test(base) ? `${base}000000` : undefined;
  const sequence = policyDocumentSequence(documentNumber, fullPolicyNumber);
  return sequence ? `${base}:${sequence}` : null;
}

function readReferences(policy: string, description: string, clause: RegExp) {
  const targets = new Set<string>();
  let mentioned = false;
  let invalid = false;
  for (const match of description.matchAll(clause)) {
    mentioned = true;
    let remainder = description.slice(match.index + match[0].length);
    let number = FIRST_REFERENCE.exec(remainder);
    if (!number) invalid = true;
    while (number) {
      const target = documentLineageId(policy, number[1]);
      if (target) targets.add(target);
      else invalid = true;
      remainder = remainder.slice(number[0].length);
      number = ADDITIONAL_REFERENCE.exec(remainder);
    }
  }
  return { targets, mentioned, invalid };
}

function selectCancellation(
  id: string,
  document: DocumentEvidence,
  documents: ReadonlyMap<string, DocumentEvidence>,
) {
  const structured = new Set<string>();
  const described = new Set<string>();
  const types = new Set<string>();
  let replacementReason = false;
  let incompatibleReason = false;
  let invalid = document.types.size !== 1;

  for (const signal of document.signals) {
    if (normalize(signal.type) !== "C") continue;
    const type = normalize(signal.cancellationType);
    if (type) types.add(type);
    const target = documentLineageId(signal.policyNumber, signal.cancelledDocumentNumber);
    if (target) structured.add(target);
    else if (signal.cancelledDocumentNumber?.trim()) invalid = true;

    const description = normalize(signal.description);
    const replacement = readReferences(signal.policyNumber, description, REPLACEMENT_CLAUSE);
    const cancellation = readReferences(signal.policyNumber, description, CANCELLATION_CLAUSE);
    replacementReason ||= replacement.mentioned;
    incompatibleReason ||= TERMINATION_REASON.test(description);
    invalid ||= replacement.invalid || cancellation.invalid;
    for (const target of [...replacement.targets, ...cancellation.targets]) described.add(target);
  }

  const targets = new Set([...structured, ...described]);
  const replacement = types.has("SUBSTITUICAO") || replacementReason;
  const conflict =
    invalid ||
    structured.size !== 1 ||
    targets.size !== 1 ||
    types.size > 1 ||
    (replacement && incompatibleReason) ||
    (replacementReason && types.size > 0 && !types.has("SUBSTITUICAO")) ||
    [...targets].some(
      (target) => target.slice(-6) >= document.sequence || documents.get(target)?.types.has("C"),
    );

  return { evidence: { id, sequence: document.sequence, replacement, conflict }, targets };
}

/** Resolves document versions from an explicit A reference and a compatible C. */
export function buildDocumentLineage(signals: readonly DocumentLineageSignal[]): DocumentLineage {
  const documents = new Map<string, DocumentEvidence>();
  for (const signal of signals) {
    const type = normalize(signal.type);
    if (type !== "A" && type !== "B" && type !== "C") continue;
    const id = documentLineageId(signal.policyNumber, signal.documentNumber);
    if (!id || id.endsWith(":000000")) continue;
    const document = documents.get(id) ?? { sequence: id.slice(-6), types: new Set(), signals: [] };
    document.types.add(type);
    document.signals.push(signal);
    documents.set(id, document);
  }

  const unresolved = new Map<string, DocumentLineageIssue>();
  function flag(id: string, issue: DocumentLineageIssue) {
    const existing = unresolved.get(id);
    if (!existing || ISSUE_PRIORITY[issue] > ISSUE_PRIORITY[existing]) unresolved.set(id, issue);
  }

  const cancellationsByTarget = new Map<string, CancellationEvidence[]>();
  const cancelled = new Set<string>();
  for (const [id, document] of documents) {
    if (!document.types.has("C")) continue;
    const { evidence, targets } = selectCancellation(id, document, documents);
    for (const target of targets) {
      const cancellations = cancellationsByTarget.get(target) ?? [];
      cancellations.push(evidence);
      cancellationsByTarget.set(target, cancellations);
      if (evidence.conflict) flag(target, "conflicting-evidence");
      else cancelled.add(target);
    }
  }

  const candidatesByPredecessor = new Map<string, DocumentReplacementEdge[]>();
  for (const [id, document] of documents) {
    if (!document.types.has("A")) continue;
    const targets = new Set<string>();
    const approvedCancellations = new Set<string>();
    let describedReplacement = false;
    let approvedReplacement = false;
    let regularDescription = false;
    let invalid = false;
    for (const signal of document.signals) {
      if (normalize(signal.type) !== "A") continue;
      const description = normalize(signal.description);
      const references = readReferences(signal.policyNumber, description, REPLACEMENT_CLAUSE);
      describedReplacement ||= references.mentioned;
      regularDescription ||= !!description && !references.mentioned;
      invalid ||= references.invalid;
      for (const target of references.targets) targets.add(target);
      const approved = signal.approvedPredecessor;
      if (approved !== undefined) {
        approvedReplacement = true;
        const sequence = typeof approved === "string" ? approved : approved.predecessorNumber;
        const target = documentLineageId(signal.policyNumber, sequence);
        if (target) targets.add(target);
        else invalid = true;
        if (typeof approved !== "string") {
          const cancellation = documentLineageId(signal.policyNumber, approved.cancellationNumber);
          if (cancellation) approvedCancellations.add(cancellation);
          else invalid = true;
        }
      }
    }
    if (!describedReplacement && !approvedReplacement) continue;

    const [predecessorId] = targets;
    const conflict =
      document.types.size !== 1 ||
      (describedReplacement && regularDescription) ||
      targets.size > 1 ||
      approvedCancellations.size > 1;
    if (conflict || invalid || !predecessorId) {
      const issue = conflict ? "conflicting-evidence" : "invalid-reference";
      flag(id, issue);
      for (const target of targets) flag(target, issue);
      continue;
    }
    if (
      predecessorId.slice(-6) >= document.sequence ||
      documents.get(predecessorId)?.types.has("C")
    ) {
      flag(id, "invalid-reference");
      continue;
    }

    const sourceCancellations = cancellationsByTarget.get(predecessorId) ?? [];
    const [approvedCancellation] = approvedCancellations;
    // A ordem excepcional exige o C exato do dossiê e um único cancelamento na fonte.
    const eligible = approvedCancellation
      ? sourceCancellations
      : sourceCancellations.filter((cancellation) => cancellation.sequence < document.sequence);
    const [cancellation] = eligible;
    if (
      !cancellation ||
      eligible.length !== 1 ||
      (approvedCancellation !== undefined && approvedCancellation !== cancellation.id) ||
      cancellation.conflict ||
      !cancellation.replacement
    ) {
      const issue = cancellation ? "conflicting-evidence" : "missing-cancellation";
      flag(predecessorId, issue);
      flag(id, issue);
      continue;
    }

    const candidates = candidatesByPredecessor.get(predecessorId) ?? [];
    candidates.push({ predecessorId, successorId: id, cancellationId: cancellation.id });
    candidatesByPredecessor.set(predecessorId, candidates);
  }

  const edges: DocumentReplacementEdge[] = [];
  const linkedCancellations = new Set<string>();
  for (const [predecessor, candidates] of candidatesByPredecessor) {
    if (candidates.length !== 1) {
      flag(predecessor, "conflicting-evidence");
      for (const candidate of candidates) flag(candidate.successorId, "conflicting-evidence");
      continue;
    }
    const [edge] = candidates;
    edges.push(edge);
    linkedCancellations.add(edge.cancellationId);
  }

  for (const [target, cancellations] of cancellationsByTarget) {
    if (cancellations.some((item) => item.replacement && !linkedCancellations.has(item.id))) {
      flag(target, "missing-replacement");
    }
  }

  return {
    edges: edges.sort((left, right) => left.successorId.localeCompare(right.successorId)),
    cancelled,
    unresolved: new Map([...unresolved].sort(([left], [right]) => left.localeCompare(right))),
  };
}
