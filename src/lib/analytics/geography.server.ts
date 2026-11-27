import { unwrapProposta } from "../excelsior/translate.ts";
import type { PolicyStatus } from "../policies/status.ts";
import { CONTRACT_STATES, type PortfolioState } from "./contract-scope.ts";
import {
  geographicMunicipalities,
  geographicStates,
  normalizeGeographicName,
} from "./geography-catalog.ts";
import type { GeographicAnalytics, PublishedGeographicMetric } from "./geography.ts";

const MIN_DISTINCT_PEOPLE = 5;
const BR_COUNTRIES = new Set(["BR", "BRA", "BRASIL", "BRAZIL", "076", "76"]);
const RESIDENTIAL_TYPES = new Set(["RESIDENCIAL", "RESIDENCIA"]);
const metrics = ["policies", "capital", "delinquencyRate"] as const;

interface PolicySource {
  policyNumber: string;
  state: PortfolioState;
  status?: PolicyStatus;
  proposal: unknown;
}

interface Territory {
  stateCode: string;
  municipalityCode: string | null;
}

interface Contribution {
  territory: Territory | null;
  subject: string | null;
  value: number;
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

const records = (value: unknown) => (Array.isArray(value) ? value.map(object) : []);

const stateCodes = new Map(
  Object.values(geographicStates).flatMap(({ code, name, abbreviation }) =>
    [code, abbreviation, name].map((alias) => [normalizeGeographicName(alias), code] as const),
  ),
);

const cityCodes = new Map<string, string | null>();
for (const { code, name } of Object.values(geographicMunicipalities)) {
  const key = `${code.slice(0, 2)}:${normalizeGeographicName(name)}`;
  cityCodes.set(key, cityCodes.has(key) ? null : code);
}

function insuredPart(proposal: Record<string, unknown>) {
  const parties = records(proposal.partes).filter(
    (part) => normalizeGeographicName(part.papel_parte) === "SEGURADO",
  );
  return parties.length === 1 ? parties[0]! : {};
}

function findTerritory(insured: Record<string, unknown>): Territory | null {
  const addresses = records(insured.enderecos);
  const residential = addresses.filter((address) =>
    RESIDENTIAL_TYPES.has(normalizeGeographicName(address.tipo_endereco)),
  );
  const preferred = residential.length ? residential : addresses;
  const candidates = preferred.flatMap((address) => {
    const country = normalizeGeographicName(address.pais);
    const stateCode = stateCodes.get(normalizeGeographicName(address.estado));
    if (!stateCode || (country && !BR_COUNTRIES.has(country))) return [];
    const city = normalizeGeographicName(address.cidade);
    const municipalityCode = cityCodes.get(`${stateCode}:${city}`) ?? null;
    return [{ stateCode, municipalityCode }];
  });

  const states = new Set(candidates.map(({ stateCode }) => stateCode));
  if (states.size !== 1) return null;
  const cities = new Set(candidates.flatMap(({ municipalityCode }) => municipalityCode ?? []));
  return {
    stateCode: candidates[0]!.stateCode,
    municipalityCode: cities.size === 1 ? [...cities][0]! : null,
  };
}

export function readPolicyTerritory(source: unknown): Territory | null {
  return findTerritory(insuredPart(unwrapProposta(source).proposta));
}

function verifiedCpf(input: unknown): string | null {
  if (typeof input !== "string" || !/^\d{11}$|^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(input.trim())) {
    return null;
  }
  const cpf = input.replace(/\D/g, "");
  if (/^(\d)\1{10}$/.test(cpf)) return null;
  const digits = Array.from(cpf, Number);
  for (const index of [9, 10]) {
    const sum = digits
      .slice(0, index)
      .reduce((total, digit, i) => total + digit * (index + 1 - i), 0);
    if (((sum * 10) % 11) % 10 !== digits[index]) return null;
  }
  return cpf;
}

function privacySubject(insured: Record<string, unknown>): string | null {
  const documents = records(insured.documentos_identificacao).filter(
    (doc) => normalizeGeographicName(doc.tipo_identificacao) === "CPF",
  );
  const cpf = new Set(
    documents.flatMap(({ valor_identificacao }) => verifiedCpf(valor_identificacao) ?? []),
  );
  return cpf.size === 1 ? [...cpf][0]! : null;
}

function capitalCents(proposal: Record<string, unknown>): number | null {
  const limit = object(proposal.limite_maximo_apolice);
  if (normalizeGeographicName(limit.moeda_limite_total) !== "USD") return null;
  const raw = limit.valor_limite_total;
  if (typeof raw !== "number" && (typeof raw !== "string" || !/^\d+(\.\d{1,2})?$/.test(raw.trim())))
    return null;
  const amount = Number(raw);
  const cents = Math.round(amount * 100);
  return amount > 0 && Number.isSafeInteger(cents) ? cents : null;
}

function byLocation(
  rows: readonly Contribution[],
  codeFor: (row: Contribution) => string | undefined | null,
) {
  const groups = new Map<string, Contribution[]>();
  const residual: Contribution[] = [];
  for (const row of rows) {
    const code = codeFor(row);
    if (!code) {
      residual.push(row);
      continue;
    }
    const group = groups.get(code) ?? [];
    group.push(row);
    groups.set(code, group);
  }
  return { groups, residual };
}

function enoughPeople(rows: readonly Contribution[]) {
  const subjects = new Set<string>();
  for (const { subject } of rows) {
    if (subject) subjects.add(subject);
    if (subjects.size >= MIN_DISTINCT_PEOPLE) return true;
  }
  return false;
}

function isPublishable(rows: readonly Contribution[], metric: PublishedGeographicMetric): boolean {
  if (metric === "delinquencyRate") {
    return (
      enoughPeople(rows.filter(({ value }) => value === 1)) &&
      enoughPeople(rows.filter(({ value }) => value === 0))
    );
  }
  return enoughPeople(rows) && Number.isSafeInteger(sum(rows));
}

function sum(rows: readonly Contribution[]) {
  return rows.reduce((total, { value }) => total + value, 0);
}

function protectComplement(
  rows: readonly Contribution[],
  codeFor: (row: Contribution) => string | undefined | null,
  metric: PublishedGeographicMetric,
) {
  const { groups, residual } = byLocation(rows, codeFor);
  const releasable = new Set<string>();
  for (const [code, group] of groups) {
    if (isPublishable(group, metric)) {
      releasable.add(code);
    } else {
      for (const row of group) residual.push(row);
    }
  }
  // Preserve a sufficiently large residual even if the exact parent total is known.
  if (residual.length && !isPublishable(residual, metric) && releasable.size) {
    const [additional] = [...releasable].sort(
      (a, b) => groups.get(a)!.length - groups.get(b)!.length || a.localeCompare(b),
    );
    releasable.delete(additional!);
  }
  return { groups, releasable };
}

export function deriveGeographicAnalytics(
  policies: readonly PolicySource[],
  referenceDate: string,
): GeographicAnalytics {
  const contributions = new Map(
    CONTRACT_STATES.map((state) => [
      state,
      { policies: [], capital: [], delinquencyRate: [] } as Record<
        PublishedGeographicMetric,
        Contribution[]
      >,
    ]),
  );
  const seen = new Set<string>();
  for (const policy of policies) {
    if (!policy.policyNumber || seen.has(policy.policyNumber)) continue;
    seen.add(policy.policyNumber);
    const { proposta } = unwrapProposta(policy.proposal);
    const insured = insuredPart(proposta);
    const territory = findTerritory(insured);
    const subject = privacySubject(insured);
    const rows = contributions.get(policy.state)!;
    rows.policies.push({ territory, subject, value: 1 });
    const capital = capitalCents(proposta);
    if (capital !== null) rows.capital.push({ territory, subject, value: capital });
    if (
      policy.state === "ATIVA" &&
      (policy.status === "PAGA" ||
        policy.status === "ABERTA" ||
        policy.status === "ATRASADA" ||
        policy.status === "INADIMPLENTE")
    ) {
      rows.delinquencyRate.push({
        territory,
        subject,
        value: Number(policy.status === "INADIMPLENTE"),
      });
    }
  }

  const cells: GeographicAnalytics["cells"] = {};
  for (const metric of metrics) {
    // Keep all availability and people counts local. Publish only masked values by exact DP-22 mask.
    const regions = new Map<
      string,
      Map<number, { sum: number; count: number; released: boolean }>
    >();
    for (const [index, state] of CONTRACT_STATES.entries()) {
      const rows = contributions.get(state)![metric];
      const states = protectComplement(rows, (row) => row.territory?.stateCode, metric);
      const note = (code: string, group: readonly Contribution[], released: boolean) => {
        const byStatus = regions.get(code) ?? new Map();
        byStatus.set(1 << index, { sum: sum(group), count: group.length, released });
        regions.set(code, byStatus);
      };

      for (const [stateCode, group] of states.groups) {
        const stateReleased = states.releasable.has(stateCode);
        note(stateCode, group, stateReleased);
        const cities = protectComplement(group, (row) => row.territory?.municipalityCode, metric);
        for (const [code, cityRows] of cities.groups) {
          note(code, cityRows, stateReleased && cities.releasable.has(code));
        }
      }
    }

    for (const [code, byStatus] of regions) {
      for (let mask = 1; mask < 8; mask += 1) {
        const included = [...byStatus].filter(([bit]) => mask & bit).map(([, row]) => row);
        if (!included.length || !included.every(({ released }) => released)) continue;
        const total = included.reduce((value, row) => value + row.sum, 0);
        if (!Number.isSafeInteger(total)) continue;
        const value =
          metric === "delinquencyRate"
            ? total / included.reduce((count, row) => count + row.count, 0)
            : total;
        const territory = (cells[code] ??= {});
        (territory[mask] ??= {})[metric] = value;
      }
    }
  }

  return { referenceDate, cells };
}
