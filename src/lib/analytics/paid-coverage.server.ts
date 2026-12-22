import {
  anniversary,
  type CoverageBucket,
  type PaidCoverage,
} from "./paid-coverage.ts";
import { isCivilDate } from "./date-filter.ts";
import { contractEffectiveDate } from "./contract-effective-date.ts";
import type {
  Reconciliation,
  DocumentaryInstallment,
} from "./financial-reconciliation.ts";
import type { PolicyStatus } from "../policies/status.ts";

type Interval = { start: string; end: string };
type Document = { proposal: unknown; source: unknown; policy: string };
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

function civil(value: unknown) {
  if (isCivilDate(value)) return value;
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    return null;
  const date = value.slice(0, 10);
  return isCivilDate(date) ? date : null;
}

function interval(proposal: unknown): Interval | null {
  const items = object(proposal).itens;
  if (!Array.isArray(items)) return null;
  let result: Interval | null = null;
  for (const item of items) {
    const covers = object(item).coberturas;
    if (!Array.isArray(covers) || !covers.length) return null;
    for (const cover of covers) {
      const dates = object(object(cover).datas);
      const start = civil(dates.inicio_vigencia_cobertura);
      const end = civil(dates.fim_vigencia_cobertura);
      if (
        !start ||
        !end ||
        end <= start ||
        (result && (start !== result.start || end !== result.end))
      )
        return null;
      result = { start, end };
    }
  }
  return result;
}

// Reuse the verified chain. An administrative replacement can shorten its period,
// but cannot establish a second purchase or extend an unrelated obligation.
export function summarizePaidCoverage(
  reconciliation: Reconciliation,
  records: readonly DocumentaryInstallment[],
  docs: ReadonlyMap<string, Document>,
  statuses: ReadonlyMap<string, PolicyStatus>,
  asOf: string,
): PaidCoverage {
  const byId = new Map(records.map((row) => [row.id, row]));
  const contracts = new Map<
    string,
    { initial?: Interval; periods: Interval[] }
  >();
  const pending = new Map<string, Interval[]>();
  function flag(policy: string, period: Interval | null) {
    const list = pending.get(policy) ?? [];
    list.push(period ?? { start: "0001-01-01", end: "9999-12-31" });
    pending.set(policy, list);
  }
  const excluded = new Set<string>();
  const documents = new Map<
    string,
    {
      id: string;
      numero_apolice: string;
      numero_endosso: string;
      proposta: unknown;
    }[]
  >();
  for (const [id, doc] of docs) {
    const list = documents.get(doc.policy) ?? [];
    list.push({
      id,
      numero_apolice: doc.policy,
      numero_endosso: id.slice(-6),
      proposta: doc.source,
    });
    documents.set(doc.policy, list);
  }
  for (const issue of reconciliation.issues) {
    if (issue.affectsPayments === false) continue;
    for (const id of issue.documentaryIds) {
      const row = byId.get(id);
      if (row?.payment)
        flag(row.policyId, interval(docs.get(row.documentId)?.proposal));
    }
  }
  for (const obligation of reconciliation.obligations) {
    const { policyId, payment, currentDocumentaryId } = obligation;
    if (
      !payment ||
      obligation.paymentStatus !== "settled" ||
      obligation.terminated ||
      !currentDocumentaryId ||
      (payment.date && payment.date > asOf)
    )
      continue;
    const root = byId.get(obligation.id);
    const current = byId.get(currentDocumentaryId);
    if (!root || !current) continue;
    const original = root.documentId.endsWith(":000000");
    const source = docs.get(root.documentId);
    const wrapper = object(
      object(object(source?.source).endosso_A).proposta_endosso_A,
    );
    if (
      root.confirmedLineage ||
      (!original && wrapper.motivo_endosso !== "FATURA")
    ) {
      flag(policyId, interval(source?.proposal));
      continue;
    }
    const initial = interval(source?.proposal);
    const active = interval(docs.get(current.documentId)?.proposal);
    if (!initial || !active || initial.start !== active.start) {
      if (original) excluded.add(policyId);
      else flag(policyId, initial ?? active);
      continue;
    }
    const entry = contracts.get(policyId) ?? { periods: [] };
    if (original) entry.initial = initial;
    entry.periods.push({
      start: initial.start,
      end: active.end < initial.end ? active.end : initial.end,
    });
    contracts.set(policyId, entry);
  }
  const groups = new Map<string, CoverageBucket>();
  for (const [policy, entry] of contracts) {
    if (!entry.initial) {
      excluded.add(policy);
      continue;
    }
    const { start, end } = entry.initial;
    if (start > asOf) continue;
    const days = (Date.parse(end) - Date.parse(start)) / 86400000;
    const frequency =
      days >= 365 && days <= 366
        ? "annual"
        : days >= 28 && days <= 32
          ? "monthly"
          : null;
    if (!frequency) {
      excluded.add(policy);
      continue;
    }
    const cancelled = statuses.get(policy) === "CANCELADA";
    const stop = cancelled
      ? contractEffectiveDate(documents.get(policy) ?? [], "CANCELADA", asOf)
          ?.effectiveOn
      : undefined;
    if (stop && stop <= start) {
      excluded.add(policy);
      continue;
    }
    const key = start + frequency;
    const bucket = groups.get(key) ?? {
      date: start,
      frequency,
      contracts: 0,
      paid: Array<number>(12).fill(0),
      uncertain: Array<number>(12).fill(0),
    };
    bucket.contracts++;
    for (let j = 0; j < 12; j++) {
      const day = anniversary(start, j);
      if (day > asOf || (stop && day >= stop)) break;
      const covers = (p: Interval) => p.start <= day && day < p.end;
      if (j > 0 && cancelled && !stop) bucket.uncertain[j]!++;
      else if (entry.periods.some(covers)) bucket.paid[j]!++;
      else if (pending.get(policy)?.some(covers)) bucket.uncertain[j]!++;
    }
    groups.set(key, bucket);
  }
  for (const policy of pending.keys())
    if (!contracts.has(policy)) excluded.add(policy);
  return { asOf, buckets: [...groups.values()], excluded: excluded.size };
}
