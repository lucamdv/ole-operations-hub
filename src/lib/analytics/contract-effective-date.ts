import { fortalezaDateKey } from "../kpis/derive.ts";
import { policyDocumentSequence } from "../policies/status.ts";
import type { PortfolioState } from "./contract-scope.ts";
import { isCivilDate } from "./date-filter.ts";

interface ContractDocument {
  id: string;
  numero_apolice: string;
  numero_endosso: string;
  proposta: unknown;
}

export const EFFECTIVE_DATE_SOURCES = [
  "contract-register", "ole.coverage-start", "ole.coverage-end", "ole.contract-suspension",
] as const;
export type EffectiveDateSource = (typeof EFFECTIVE_DATE_SOURCES)[number];

const record = (input: unknown): Record<string, unknown> =>
  input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
const normalize = (input: unknown) => typeof input === "string"
  ? input.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase() : "";
const field = (input: unknown) => typeof input === "string" ? input : undefined;

function uniqueDate(values: unknown[], explicitInstant = false) {
  const dates = new Set<string>();
  for (const value of values) {
    if (value === undefined || value === null || value === "") continue;
    if (isCivilDate(value)) dates.add(value);
    else if (typeof value === "string" && isCivilDate(value.slice(0, 10)) &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
      Number.isFinite(Date.parse(value))) {
      dates.add(explicitInstant ? fortalezaDateKey(value) : value.slice(0, 10));
    } else return null;
  }
  return dates.size === 1 ? [...dates][0]! : null;
}

function windowOf(proposal: Record<string, unknown>) {
  const dates = record(proposal.datas);
  const start = uniqueDate([dates.inicio_vigencia]);
  const end = uniqueDate([dates.fim_vigencia]);
  return start && end && start <= end ? { start, end } : null;
}

function endorsementFields(proposal: unknown, type: "A" | "C") {
  const envelope = record(record(proposal)[`endosso_${type}`]);
  const wrapper = record(envelope[`proposta_endosso_${type}`]);
  return [wrapper, record(wrapper.proposta), envelope];
}

export function contractEffectiveDate(
  documents: readonly ContractDocument[], state: PortfolioState, observedOn: string,
) {
  const originals = documents.filter(({ numero_apolice, numero_endosso }) =>
    policyDocumentSequence(numero_endosso, numero_apolice) === "000000");
  const original = originals.length === 1 ? originals[0] : undefined;
  const originalWindow = original && windowOf(record(original.proposta));
  if (state === "ATIVA") {
    return original && originalWindow && originalWindow.start <= observedOn ? {
      documentId: original.id, effectiveOn: originalWindow.start, source: "ole.coverage-start" as const,
    } : null;
  }

  const type = state === "CANCELADA" ? "A" : "C";
  const source: EffectiveDateSource = state === "CANCELADA" ? "ole.coverage-end" : "ole.contract-suspension";
  const candidates: { documentId: string; effectiveOn: string; source: EffectiveDateSource }[] = [];
  let unresolved = false;
  for (const document of documents) {
    const fields = endorsementFields(document.proposta, type);
    const reasons = new Set(fields.map((item) => normalize(item.motivo_endosso)).filter(Boolean));
    const relevant = [...reasons].some((reason) => state === "CANCELADA"
      ? ["RESILICAO", "DESISTENCIA"].includes(reason)
      : ["INADIMPLENCIA", "SUSPENSAO"].includes(reason));
    if (!relevant) continue;
    const sequence = policyDocumentSequence(document.numero_endosso, document.numero_apolice);
    const lowerBound = originalWindow?.start;
    const explicit = fields.flatMap((item) => {
      const key = state === "CANCELADA" ? "data_encerramento_cobertura" : "data_suspensao";
      return [item[key], record(item.datas)[key]];
    });
    const hasExplicitDate = explicit.some((value) => value != null && value !== "");
    let effectiveOn = uniqueDate(explicit, true);
    if (state === "CANCELADA") {
      const reduced = windowOf(fields[1]!);
      if (!hasExplicitDate && originalWindow && reduced?.start === originalWindow.start &&
        reduced.end < originalWindow.end) effectiveOn = reduced.end;
      if (effectiveOn && reduced && reduced.end !== effectiveOn) effectiveOn = null;
    } else {
      const targets = new Set(fields.map((item) => field(item.numero_endosso_cancelado)).filter(Boolean)
        .map((target) => policyDocumentSequence(target, document.numero_apolice)));
      const [target] = targets;
      const validTarget = targets.size === 1 && target && sequence && target < sequence &&
        documents.some((item) => item.numero_apolice === document.numero_apolice &&
          policyDocumentSequence(item.numero_endosso, item.numero_apolice) === target &&
          !record(item.proposta).endosso_C);
      if (!validTarget || fields.some((item) => normalize(item.tipo_cancelamento) === "SUBSTITUICAO")) effectiveOn = null;
    }
    if (reasons.size !== 1 || !sequence || sequence === "000000" || !effectiveOn ||
      effectiveOn > observedOn || (lowerBound && effectiveOn < lowerBound)) {
      unresolved = true;
      continue;
    }
    candidates.push({ documentId: document.id, effectiveOn, source });
  }
  return !unresolved && candidates.length === 1 ? candidates[0]! : null;
}
