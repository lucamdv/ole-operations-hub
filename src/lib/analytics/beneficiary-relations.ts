import { unwrapProposta } from "../excelsior/translate.ts";
import { CONTRACT_STATES, type PortfolioState } from "./contract-scope.ts";

const RELATION_LABELS = {
  spouse: "Cônjuge",
  child: "Filhos e enteados",
  parent: "Genitores",
  partner: "Companheiro(a)",
  sibling: "Irmãos",
  unknown: "Parentesco indeterminado",
} as const;

export type Relation = keyof typeof RELATION_LABELS;
type CountsByRelation = Partial<Record<Relation, number>>;

interface PolicySource {
  state: PortfolioState;
  proposta: unknown;
}

interface BeneficiaryCoverage {
  eligiblePolicies: number;
  policiesWithBeneficiaries: number;
  identifiedBeneficiaries: number;
  entriesWithoutIdentity: number;
  conflictingBeneficiaries: number;
}

interface BeneficiaryTotals extends BeneficiaryCoverage {
  beneficiaries: CountsByRelation;
  policies: CountsByRelation;
}

export type BeneficiaryRelationsByState = Record<PortfolioState, BeneficiaryTotals>;

export interface BeneficiaryRelationRow {
  relation: Relation;
  label: string;
  count: number;
  share: number;
}

const KNOWN_RELATIONS = [
  ["spouse", /^(?:CONJUGES?|ESPOS[OA]S?|MARIDOS?)\b/],
  ["child", /^(?:FILH[OA]S?|ENTEAD[OA]S?)\b/],
  ["parent", /^(?:MAES?|PAIS?|GENITOR(?:A|AS|ES)?)\b/],
  ["partner", /^(?:COMPANHEIR[OA]S?|UNIAO ESTAVEL)\b/],
  ["sibling", /^(?:IRMAOS?|IRMAS?)\b/],
] as const;

export function normalizedRelation(value: unknown): Relation {
  if (typeof value !== "string") return "unknown";
  const text = value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
  return KNOWN_RELATIONS.find(([, pattern]) => pattern.test(text))?.[0] ?? "unknown";
}

export function beneficiaryIdentity(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  return typeof value === "string" ? value.trim() || null : null;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

function emptyTotals(): BeneficiaryTotals {
  return {
    eligiblePolicies: 0,
    policiesWithBeneficiaries: 0,
    identifiedBeneficiaries: 0,
    entriesWithoutIdentity: 0,
    conflictingBeneficiaries: 0,
    beneficiaries: {},
    policies: {},
  };
}

function addCount(counts: CountsByRelation, relation: Relation, count = 1) {
  counts[relation] = (counts[relation] ?? 0) + count;
}

/** Source identity is scoped to a single policy and discarded before returning aggregates. */
export function deriveBeneficiaryRelationsByState(
  policies: readonly PolicySource[],
): BeneficiaryRelationsByState {
  const byState = {
    ATIVA: emptyTotals(),
    SUSPENSA: emptyTotals(),
    CANCELADA: emptyTotals(),
  };
  for (const policy of policies) {
    const totals = byState[policy.state];
    totals.eligiblePolicies += 1;

    const { proposta } = unwrapProposta(policy.proposta);
    const entries = records(proposta.itens).flatMap((item) =>
      records(item.coberturas).flatMap((coverage) => records(coverage.beneficiarios)),
    );
    if (entries.length === 0) continue;
    totals.policiesWithBeneficiaries += 1;

    const relationsByIdentity = new Map<string, Set<Relation>>();
    const policyRelations = new Set<Relation>();
    for (const entry of entries) {
      const identity = beneficiaryIdentity(entry.id_pessoa_beneficiario);
      const relation = normalizedRelation(entry.parentesco_beneficiario);
      if (identity === null) {
        totals.entriesWithoutIdentity += 1;
        policyRelations.add(relation);
      } else {
        const recognizedRelations = relationsByIdentity.get(identity) ?? new Set<Relation>();
        if (relation !== "unknown") recognizedRelations.add(relation);
        relationsByIdentity.set(identity, recognizedRelations);
      }
    }

    totals.identifiedBeneficiaries += relationsByIdentity.size;
    for (const recognized of relationsByIdentity.values()) {
      if (recognized.size > 1) totals.conflictingBeneficiaries += 1;
      const relation = recognized.size === 1 ? [...recognized][0]! : "unknown";
      addCount(totals.beneficiaries, relation);
      policyRelations.add(relation);
    }
    for (const relation of policyRelations) addCount(totals.policies, relation);
  }
  return byState;
}

export function relationRows(
  counts: CountsByRelation,
  denominator: number,
): BeneficiaryRelationRow[] {
  if (denominator === 0) return [];
  return (Object.keys(RELATION_LABELS) as Relation[])
    .flatMap((relation) => {
      const count = counts[relation] ?? 0;
      return count
        ? [{ relation, label: RELATION_LABELS[relation], count, share: count / denominator }]
        : [];
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));
}

export { records as beneficiaryRecords };

export function summarizeBeneficiaryRelations(
  byState: BeneficiaryRelationsByState,
  states: readonly PortfolioState[],
) {
  const total = emptyTotals();
  for (const state of CONTRACT_STATES) {
    if (!states.includes(state)) continue;
    const item = byState[state];
    total.eligiblePolicies += item.eligiblePolicies;
    total.policiesWithBeneficiaries += item.policiesWithBeneficiaries;
    total.identifiedBeneficiaries += item.identifiedBeneficiaries;
    total.entriesWithoutIdentity += item.entriesWithoutIdentity;
    total.conflictingBeneficiaries += item.conflictingBeneficiaries;
    for (const relation of Object.keys(RELATION_LABELS) as Relation[]) {
      addCount(total.beneficiaries, relation, item.beneficiaries[relation] ?? 0);
      addCount(total.policies, relation, item.policies[relation] ?? 0);
    }
  }

  return {
    ...total,
    beneficiaries: relationRows(total.beneficiaries, total.identifiedBeneficiaries),
    policies: relationRows(total.policies, total.eligiblePolicies),
  };
}
