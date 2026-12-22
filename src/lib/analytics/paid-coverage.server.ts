import {
  anniversary,
  type CoverageBucket,
  type PaidCoverage,
} from "./paid-coverage.ts";
import { isCivilDate } from "./date-filter.ts";
import { contractEffectiveDate } from "./contract-effective-date.ts";
import type { DocumentLineage } from "./document-lineage.ts";
import type { PolicyStatus } from "../policies/status.ts";

type Interval = { start: string; end: string };
interface Evidence {
  id: string;
  policy: string;
  source: unknown;
  proposal: unknown;
  original: boolean;
  cancellation: boolean;
  target: string | null;
  annulled: boolean;
  replacement: boolean;
  reason: string | null;
  description: string;
  observed: boolean;
  paid: boolean;
}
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

// A paid interval proves coverage, not a second cash receipt. Keep this
// projection separate from monetary reconciliation and its due-date slots.
export function summarizePaidCoverage(
  documents: readonly Evidence[],
  lineage: DocumentLineage,
  statuses: ReadonlyMap<string, PolicyStatus>,
  asOf: string,
): PaidCoverage {
  const predecessors = new Map(
    lineage.edges.map((edge) => [edge.successorId, edge.predecessorId]),
  );
  const byPolicy = new Map<string, Evidence[]>();
  for (const doc of documents) {
    const list = byPolicy.get(doc.policy) ?? [];
    list.push(doc);
    byPolicy.set(doc.policy, list);
  }
  const excluded = new Set<string>();
  const groups = new Map<string, CoverageBucket>();
  for (const [policy, docs] of byPolicy) {
    if (!docs.some((doc) => doc.observed)) continue;
    const originals = docs.filter((doc) => doc.original);
    const original = originals[0];
    const initial = original && interval(original.proposal);
    if (originals.length !== 1 || !initial) {
      excluded.add(policy);
      continue;
    }
    const { start, end } = initial;
    const changes = docs.filter((doc) => doc.cancellation);
    const cancellations = (id: string) =>
      changes.filter((doc) => doc.target === id);
    const originalChanges = cancellations(original.id);
    if (originalChanges.some((doc) => doc.annulled)) continue;
    if (originalChanges.some((doc) => !doc.replacement)) {
      excluded.add(policy);
      continue;
    }
    const periods: Interval[] = [];
    const pending: Interval[] = [];
    let acquired = false;
    const candidates = docs
      .filter(
        (doc) =>
          !doc.cancellation &&
          doc.observed &&
          !cancellations(doc.id).length &&
          !lineage.cancelled.has(doc.id),
      )
      .map((doc) => ({ doc, period: interval(doc.proposal) }));
    for (const { doc, period } of candidates) {
      if (!period) {
        pending.push({ start, end: "9999-12-31" });
        continue;
      }
      const sameStart = candidates.filter(
        (other) => other.period?.start === period.start,
      );
      if (
        !doc.paid ||
        sameStart.length !== 1 ||
        lineage.unresolved.has(doc.id)
      ) {
        pending.push(period);
        continue;
      }
      // A verified link outranks matching dates. A shifted replacement
      // cannot silently pay a different anniversary.
      let root = doc;
      let conflict = false;
      while (predecessors.has(root.id)) {
        const ancestor = docs.find(
          (item) => item.id === predecessors.get(root.id),
        );
        const intervalBefore = ancestor && interval(ancestor.proposal);
        if (
          !ancestor ||
          ancestor.id >= root.id ||
          !intervalBefore ||
          intervalBefore.start !== period.start ||
          intervalBefore.end < period.end
        ) {
          if (intervalBefore) pending.push(intervalBefore);
          conflict = true;
          break;
        }
        root = ancestor;
      }
      if (conflict) {
        pending.push(period);
        continue;
      }
      const previous = docs.filter((other) => {
        const intermediate =
          root.reason === "AJUSTE" || root.reason === "RESILICAO";
        if (
          root !== doc &&
          other !== root &&
          !(intermediate && other.original && other.id < root.id)
        )
          return false;
        if (other.cancellation || other.id >= doc.id) return false;
        const old = interval(other.proposal);
        const [change, ...extra] = cancellations(other.id);
        return (
          change?.replacement &&
          !extra.length &&
          old?.start === period.start &&
          (old.end === period.end ||
            (doc.reason === "RESILICAO" && old.end > period.end))
        );
      });
      if (period.start === start) {
        // The only surviving paid version must corroborate the initial
        // coverage. Never infer a replacement solely from adjacent numbers.
        if (
          doc.original ||
          (previous.includes(original) &&
            period.end <= end &&
            (root === original ||
              ((root === doc || previous.includes(root)) &&
                previous.every(
                  (item) =>
                    item.original ||
                    item.reason === "AJUSTE" ||
                    item.reason === "RESILICAO",
                ))))
        ) {
          acquired = true;
          periods.push(period);
        }
        continue;
      }
      if (period.start < start) continue;
      const invoice =
        doc.reason === "FATURA" ||
        (doc.reason === "AJUSTE" &&
          /^fatura mensal\b/i.test(doc.description.trim()) &&
          doc.description.includes(period.start) &&
          doc.description.includes(period.end));
      if (invoice || previous.some((old) => old.reason === "FATURA"))
        periods.push(period);
      else pending.push(period);
    }
    if (!acquired) {
      excluded.add(policy);
      continue;
    }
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
      ? contractEffectiveDate(
          docs.map((doc) => ({
            id: doc.id,
            numero_apolice: policy,
            numero_endosso: doc.id.slice(-6),
            proposta: doc.source,
          })),
          "CANCELADA",
          asOf,
        )?.effectiveOn
      : undefined;
    // A C cancelling a later invoice does not erase earlier, fully paid
    // periods. This boundary applies only to the invoice, not to churn.
    const voided = changes.filter(
      (c) => c.annulled && c.reason === "RESILICAO",
    );
    const voidedInvoice =
      voided.length === 1 &&
      docs.find(
        (doc) => doc.id === voided[0]?.target && doc.reason === "FATURA",
      );
    const boundary = voidedInvoice
      ? interval(voidedInvoice.proposal)?.start
      : undefined;
    const lastPeriodVoided =
      boundary && periods.every((p) => p.end <= boundary);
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
      if (j > 0 && cancelled && !stop && !lastPeriodVoided)
        bucket.uncertain[j]!++;
      else if (periods.some(covers)) bucket.paid[j]!++;
      else if (pending.some(covers)) bucket.uncertain[j]!++;
    }
    groups.set(key, bucket);
  }
  return { asOf, buckets: [...groups.values()], excluded: excluded.size };
}
