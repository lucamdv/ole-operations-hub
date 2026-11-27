import { unwrapProposta } from "../excelsior/translate.ts";
import {
  beneficiaryIdentity,
  beneficiaryRecords,
  normalizedRelation,
  relationRows,
  type Relation,
} from "./beneficiary-relations.ts";
import { CONTRACT_STATES, type PortfolioState } from "./contract-scope.ts";

const coverageCodes = {
  basicDeath: "0013009100040001001",
  accidentalDeath: "0013009100040001002",
} as const;
export type BeneficiaryCapitalCoverage = keyof typeof coverageCodes;
type CurrencyByRelation = Partial<Record<Relation, number>>;

function emptyCapital() {
  return {
    observedPolicies: 0,
    allocatedPolicies: 0,
    reviewPolicies: 0,
    usdCents: 0,
    byRelation: {} as CurrencyByRelation,
  };
}

const coverages = Object.keys(coverageCodes) as BeneficiaryCapitalCoverage[];
const weightTotal = 1_000_000;

function decimalUnits(value: unknown, precision: number) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(String(value).trim());
  if (!match) return null;
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > precision) return null;
  const units = Number(match[1] + fraction.padEnd(precision, "0"));
  return Number.isSafeInteger(units) && units > 0 ? units : null;
}

function readAllocation(coverage: Record<string, unknown>) {
  const limits = beneficiaryRecords(coverage.limites);
  const [limit] = limits;
  if (
    !limit ||
    limits.length !== 1 ||
    limit.tipo_limite_cobertura !== "COBERTURA" ||
    limit.moeda_limite_cobertura !== "USD"
  )
    return null;
  const usdCents = decimalUnits(limit.valor_limite_cobertura, 2);
  if (usdCents === null) return null;

  const people = new Map<string, { relation: Relation; weight: number }>();
  for (const beneficiary of beneficiaryRecords(coverage.beneficiarios)) {
    const identity = beneficiaryIdentity(beneficiary.id_pessoa_beneficiario);
    const weight = decimalUnits(beneficiary.participacao_beneficiario, 4);
    if (identity === null || weight === null || weight > weightTotal) return null;
    const relation = normalizedRelation(beneficiary.parentesco_beneficiario);
    const previous = people.get(identity);
    if (previous && (previous.relation !== relation || previous.weight !== weight)) return null;
    people.set(identity, { relation, weight });
  }
  if ([...people.values()].reduce((sum, person) => sum + person.weight, 0) !== weightTotal)
    return null;
  const quotas = [...people.values()]
    .map(({ relation, weight }) => {
      const scaled = BigInt(usdCents) * BigInt(weight);
      return {
        relation,
        floor: Number(scaled / BigInt(weightTotal)),
        remainder: Number(scaled % BigInt(weightTotal)),
      };
    })
    .sort((a, b) => b.remainder - a.remainder || a.relation.localeCompare(b.relation));
  const pending = usdCents - quotas.reduce((total, item) => total + item.floor, 0);
  return {
    usdCents,
    allocationKey: JSON.stringify([...people.entries()].sort(([a], [b]) => a.localeCompare(b))),
    byRelation: quotas.map(({ relation, floor }, index) => ({
      relation,
      cents: floor + Number(index < pending),
    })),
  };
}

export type BeneficiaryCapitalByState = Record<
  PortfolioState,
  Record<BeneficiaryCapitalCoverage, ReturnType<typeof emptyCapital>>
>;

function proposalCoverages(raw: unknown) {
  const { proposta } = unwrapProposta(raw);
  return beneficiaryRecords(proposta.itens).flatMap((item) => beneficiaryRecords(item.coberturas));
}

/** Includes comparable proposal allocations without an observed later conflict. */
export function deriveBeneficiaryCapital(
  policies: readonly {
    state: PortfolioState;
    proposta: unknown;
    laterProposals?: readonly unknown[];
  }[],
): BeneficiaryCapitalByState {
  const emptyCoverages = () => ({ basicDeath: emptyCapital(), accidentalDeath: emptyCapital() });
  const result = {
    ATIVA: emptyCoverages(),
    SUSPENSA: emptyCoverages(),
    CANCELADA: emptyCoverages(),
  };
  for (const { state, proposta: raw, laterProposals = [] } of policies) {
    const items = proposalCoverages(raw);
    const later = laterProposals.flatMap(proposalCoverages);
    for (const coverage of coverages) {
      const matches = items.filter((entry) => entry.codigo_cobertura === coverageCodes[coverage]);
      if (matches.length === 0) continue;
      const total = result[state][coverage];
      total.observedPolicies++;
      if (matches.length !== 1) continue;
      const allocation = readAllocation(matches[0]!);
      if (!allocation || !Number.isSafeInteger(total.usdCents + allocation.usdCents)) continue;
      const conflicts = later.some((entry) => {
        if (
          entry.codigo_cobertura !== coverageCodes[coverage] ||
          !("limites" in entry || "beneficiarios" in entry)
        )
          return false;
        const endorsement = readAllocation(entry);
        return (
          !endorsement ||
          endorsement.usdCents !== allocation.usdCents ||
          endorsement.allocationKey !== allocation.allocationKey
        );
      });
      if (conflicts) {
        total.reviewPolicies++;
        continue;
      }
      total.allocatedPolicies++;
      total.usdCents += allocation.usdCents;
      for (const { relation, cents } of allocation.byRelation) {
        total.byRelation[relation] = (total.byRelation[relation] ?? 0) + cents;
      }
    }
  }
  return result;
}

export function summarizeBeneficiaryCapital(
  result: BeneficiaryCapitalByState,
  states: readonly PortfolioState[],
  coverage: BeneficiaryCapitalCoverage,
) {
  const total = emptyCapital();
  for (const state of CONTRACT_STATES) {
    if (!states.includes(state)) continue;
    const item = result[state][coverage];
    total.observedPolicies += item.observedPolicies;
    total.allocatedPolicies += item.allocatedPolicies;
    total.reviewPolicies += item.reviewPolicies ?? 0;
    total.usdCents += item.usdCents;
    for (const [relation, value] of Object.entries(item.byRelation)) {
      const key = relation as Relation;
      total.byRelation[key] = (total.byRelation[key] ?? 0) + value;
    }
  }
  return { ...total, rows: relationRows(total.byRelation, total.usdCents) };
}
