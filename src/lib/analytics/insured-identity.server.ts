import { unwrapProposta } from "../excelsior/translate.ts";
import { policyDocumentSequence } from "../policies/status.ts";

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(
    (item): item is Record<string, unknown> => item !== null && typeof item === "object" && !Array.isArray(item),
  ) : [];
}

function label(value: unknown) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function cpfValue(value: unknown): string | null {
  if (typeof value !== "string" || !/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(value.trim())) {
    return null;
  }
  const cpf = value.replace(/\D/g, "");
  if (/^(\d)\1{10}$/.test(cpf)) return null;
  const digits = Array.from(cpf, Number);
  for (const index of [9, 10]) {
    const sum = digits.slice(0, index).reduce((total, digit, i) => total + digit * (index + 1 - i), 0);
    if (((sum * 10) % 11) % 10 !== digits[index]) return null;
  }
  return cpf;
}

function insuredPartCpfCandidates(insured: Record<string, unknown>) {
  return new Set(records(insured.documentos_identificacao).flatMap(document => {
    if (label(document.tipo_identificacao) !== "CPF") return [];
    const cpf = cpfValue(document.valor_identificacao);
    return cpf ? [cpf] : [];
  }));
}

export function insuredPartCpf(insured: Record<string, unknown>): string | null {
  const codes = insuredPartCpfCandidates(insured);
  return codes.size === 1 ? [...codes][0]! : null;
}

function insuredEvidence(proposal: unknown) {
  const people = records(unwrapProposta(proposal).proposta.partes)
    .filter(part => label(part.papel_parte) === "SEGURADO");
  const candidates = people.map(insuredPartCpfCandidates);
  const identities = new Set(candidates.flatMap(codes => [...codes]));
  return {
    conflict: identities.size > 1,
    cpf: identities.size === 1 && candidates.every(codes => codes.size === 1) ? [...identities][0]! : null,
  };
}

/** Only used inside server aggregates. No policy may be attributed to an ambiguous insured. */
export function readInsuredCpf(proposal: unknown): string | null {
  return insuredEvidence(proposal).cpf;
}

export function approvedHistoricalInsured(
  currentByPolicy: ReadonlyMap<string, string>,
  documents: readonly { numero_apolice: string; numero_endosso: string; proposta: unknown }[],
) {
  const originalConfirmed = new Set<string>();
  const conflicts = new Set<string>();
  for (const document of documents) {
    const policy = document.numero_apolice;
    const current = currentByPolicy.get(policy);
    if (!current) continue;
    const { cpf: observed, conflict } = insuredEvidence(document.proposta);
    if (conflict || (observed && observed !== current)) conflicts.add(policy);
    if (observed === current && policyDocumentSequence(document.numero_endosso, policy) === "000000") {
      originalConfirmed.add(policy);
    }
  }
  return new Map([...currentByPolicy].filter(([policy]) => originalConfirmed.has(policy) && !conflicts.has(policy)));
}
