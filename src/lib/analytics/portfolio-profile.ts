import { unwrapProposta } from "../excelsior/translate.ts";
import cbo from "./cbo-occupations.json" with { type: "json" };
import { ageAtDate, type PortfolioPolicyInput } from "./dashboard-core.ts";
import { readInsuredCpf } from "./insured-identity.server.ts";
import type { PortfolioState } from "./contract-scope.ts";
import {
  normalizeProfessionText,
  type PortfolioAgePartition,
  type PortfolioProfessionPartition,
  type PortfolioProfile,
} from "./portfolio-profile-summary.ts";

type PolicySource = Omit<PortfolioPolicyInput, "coverages" | "issuanceMonth"> & {
  coverages: ReadonlyArray<{ code: string | null; name: string }>;
  coverageStartMonth: string | null;
  proposta: unknown;
};

export interface InsuredProfileScope {
  states: readonly PortfolioState[];
  coverage: string | null;
  from: string | null;
  to: string | null;
}

function coverageIdentity({ code, name }: PolicySource["coverages"][number]) {
  const label = name.trim() || code?.trim();
  if (!label) return null;
  return {
    id: code?.trim() ? `code:${normalizeProfessionText(code)}` : `name:${normalizeProfessionText(label)}`,
    label,
  };
}

// Include official titles and synonyms. Ambiguous strings have no inferred classification.
const titles = new Map<string, string>();
const codesByName = new Map<string, string | null>();
for (const [code, title, ...synonyms] of cbo) {
  titles.set(code, title);
  for (const value of [title, ...synonyms]) {
    const name = normalizeProfessionText(value);
    const previous = codesByName.get(name);
    codesByName.set(name, previous === undefined || previous === code ? code : null);
  }
}

const genderVariants = [
  ["Advogada", "241005"],
  ["Administradora", "252105"],
  ["Contadora", "252210"],
  ["Engenheira civil", "214205"],
  ["Médica clínica", "225125"],
] as const;
for (const [variant, code] of genderVariants) {
  const key = normalizeProfessionText(variant);
  if (!codesByName.has(key)) codesByName.set(key, code);
}

// These declarations name broad occupations. A narrower CBO specialty requires its own text.
const broadOccupations = [
  ["Agricultor(a)", "Agricultor", "Agricultora"],
  ["Analista", "Analista"],
  ["Analista financeiro(a)", "Analista financeiro", "Analista financeira"],
  ["Arquiteto(a)", "Arquiteto", "Arquiteta"],
  ["Bancário(a)", "Bancário", "Bancária"],
  ["Comerciante", "Comerciante"],
  ["Consultor(a)", "Consultor", "Consultora"],
  ["Dentista", "Dentista", "Odontólogo", "Odontóloga"],
  ["Empresário(a)", "Empresário", "Empresária"],
  ["Engenheiro(a)", "Engenheiro", "Engenheira"],
  ["Executivo(a)", "Executivo", "Executiva"],
  ["Funcionário(a) público(a)", "Funcionário público", "Funcionária pública"],
  ["Gerente", "Gerente"],
  ["Gestor(a)", "Gestor", "Gestora"],
  ["Médico(a)", "Médico", "Médica"],
  ["Militar", "Militar"],
  ["Policial", "Policial"],
  ["Produtor(a) rural", "Produtor rural", "Produtora rural"],
  ["Professor(a)", "Professor", "Professora"],
  ["Programador(a)", "Programador", "Programadora"],
  ["Publicitário(a)", "Publicitário", "Publicitária"],
  ["Representante comercial", "Representante comercial"],
  ["Servidor(a) público(a)", "Servidor público", "Servidora pública"],
  ["Vendedor(a)", "Vendedor", "Vendedora"],
] as const;
for (const [label, first, ...variants] of broadOccupations) {
  const key = normalizeProfessionText(first);
  const cboCode = codesByName.get(key);
  const cboTitle = cboCode ? titles.get(cboCode) : undefined;
  const code =
    cboCode && cboTitle && normalizeProfessionText(cboTitle) === key ? cboCode : `declared:${key}`;
  if (!titles.has(code)) titles.set(code, label);
  for (const variant of [label, first, ...variants]) {
    codesByName.set(normalizeProfessionText(variant), code);
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function classifyProfession(proposal: unknown) {
  const { proposta } = unwrapProposta(proposal);
  const codes = new Set<string>();
  let unrecognized = false;
  for (const item of Array.isArray(proposta.itens) ? proposta.itens : []) {
    const raw = record(record(item).dados_item).ocupacao;
    if (raw === null || raw === undefined || (typeof raw === "string" && !raw.trim())) continue;
    // Only exact matches to the controlled catalog can enter the output.
    const code = typeof raw === "string" ? codesByName.get(normalizeProfessionText(raw)) : null;
    if (code) codes.add(code);
    else unrecognized = true;
  }
  const conflicting = codes.size > 1;
  return {
    code: codes.size === 1 && !unrecognized ? codes.values().next().value : undefined,
    unrecognized: unrecognized && !conflicting,
    conflicting,
  };
}

/** Filter policies first. Keep identities only in this in-memory aggregation. */
export function deriveScopedInsuredProfile(
  policies: readonly PolicySource[],
  referenceDate: string,
  scope: InsuredProfileScope,
) {
  const groups = new Map<string, PolicySource[]>();
  const from = scope.from?.slice(0, 7);
  const to = scope.to?.slice(0, 7);
  let eligiblePolicies = 0;
  let policiesWithoutIdentity = 0;
  let policiesWithoutCoverageStartMonth = 0;
  for (const policy of policies) {
    if (!scope.states.includes(policy.state) ||
        (scope.coverage && !policy.coverages.some(item => coverageIdentity(item)?.id === scope.coverage))) continue;
    const month = policy.coverageStartMonth;
    if (!month && (from || to)) {
      policiesWithoutCoverageStartMonth++;
      continue;
    }
    if (month && ((from && month < from) || (to && month > to))) continue;
    eligiblePolicies++;
    const cpf = readInsuredCpf(policy.proposta);
    if (!cpf) {
      policiesWithoutIdentity++;
      continue;
    }
    const group = groups.get(cpf) ?? [];
    group.push(policy);
    groups.set(cpf, group);
  }
  const age = { total: groups.size, ages: {} as Record<number, number> };
  const profession = { total: groups.size, counts: {} as Record<string, number>, unrecognized: 0, conflicting: 0 };
  const professionLabels: Record<string, string> = {};
  for (const group of groups.values()) {
    const births = new Set(group.flatMap(policy => policy.birthDate ? [policy.birthDate.slice(0, 10)] : []));
    if (births.size === 1) {
      const value = ageAtDate([...births][0]!, referenceDate);
      if (value !== null) age.ages[value] = (age.ages[value] ?? 0) + 1;
    }
    const occupations = group.map(policy => classifyProfession(policy.proposta));
    const codes = new Set(occupations.flatMap(item => item.code ? [item.code] : []));
    if (codes.size > 1 || occupations.some(item => item.conflicting)) profession.conflicting++;
    else if (occupations.some(item => item.unrecognized)) profession.unrecognized++;
    else if (codes.size === 1) {
      const code = [...codes][0]!;
      profession.counts[code] = (profession.counts[code] ?? 0) + 1;
      professionLabels[code] = titles.get(code)!;
    }
  }
  return { referenceDate, insuredCount: groups.size, eligiblePolicies, policiesWithoutIdentity,
    policiesWithoutCoverageStartMonth, age, profession, professionLabels };
}

/** Returns grouped counts. Proposal text, birth date and policy identity remain on the server. */
export function derivePortfolioProfile(
  policies: readonly PolicySource[],
  referenceDate: string,
): PortfolioProfile {
  const coverages = new Map<string, string>();
  const ages = new Map<string, PortfolioAgePartition>();
  const professions = new Map<string, PortfolioProfessionPartition>();
  const professionLabels: Record<string, string> = {};
  const seen = new Set<string>();

  for (const policy of policies) {
    if (seen.has(policy.numeroApolice)) continue;
    seen.add(policy.numeroApolice);
    const { state } = policy;
    const age = ageAtDate(policy.birthDate, referenceDate);
    const profession = classifyProfession(policy.proposta);
    const coverageStartMonth = policy.coverageStartMonth;
    const coverageIds = new Set<string | null>([null]);
    for (const item of policy.coverages) {
      const coverage = coverageIdentity(item);
      if (!coverage) continue;
      if (!coverages.has(coverage.id)) coverages.set(coverage.id, coverage.label);
      coverageIds.add(coverage.id);
    }

    for (const coverage of coverageIds) {
      const ageKey = JSON.stringify([state, coverage]);
      const agePartition = ages.get(ageKey) ?? { state, coverage, total: 0, ages: {} };
      agePartition.total += 1;
      if (age !== null) agePartition.ages[age] = (agePartition.ages[age] ?? 0) + 1;
      ages.set(ageKey, agePartition);

      const professionKey = JSON.stringify([state, coverage, coverageStartMonth]);
      const professionPartition = professions.get(professionKey) ?? {
        state,
        coverage,
        coverageStartMonth,
        total: 0,
        unrecognized: 0,
        conflicting: 0,
        counts: {},
      };
      professionPartition.total += 1;
      if (profession.unrecognized) professionPartition.unrecognized += 1;
      if (profession.conflicting) professionPartition.conflicting += 1;
      if (profession.code) {
        const code = profession.code;
        professionPartition.counts[code] = (professionPartition.counts[code] ?? 0) + 1;
        professionLabels[code] = titles.get(code)!;
      }
      professions.set(professionKey, professionPartition);
    }
  }

  return {
    referenceDate,
    coverages: Array.from(coverages, ([id, label]) => ({ id, label })).sort((left, right) =>
      left.label.localeCompare(right.label, "pt-BR"),
    ),
    ages: Array.from(ages.values()),
    professions: Array.from(professions.values()),
    professionLabels,
  };
}
