import { unwrapProposta } from "../excelsior/translate.ts";
import { CONTRACT_STATES, type PortfolioState } from "./contract-scope.ts";
import {
  geographicMunicipalities,
  geographicStates,
  normalizeGeographicName,
} from "./geography-catalog.ts";
import { geographicScopeMask, type GeographicAnalytics, type PublishedGeographicMetric } from "./geography.ts";
import { insuredPartCpf } from "./insured-identity.server.ts";

const MIN_DISTINCT_PEOPLE = 5;
const BR_COUNTRIES = new Set(["BR", "BRA", "BRASIL", "BRAZIL", "076", "76"]);
const RESIDENTIAL_TYPES = new Set(["RESIDENCIAL", "RESIDENCIA"]);
const metrics = ["policies", "capital", "delinquencyRate"] as const;

interface PolicySource {
  policyNumber: string;
  state: PortfolioState;
  daysOverdue?: number;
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

function privacySubject(insured: Record<string, unknown>): string | null {
  return insuredPartCpf(insured);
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

/** Stable age bands also protect queries made with different thresholds. */
function safeDelinquencyCut(rows: readonly Contribution[], threshold: number): boolean {
  const ages = new Map<number, Contribution[]>();
  for (const row of rows) {
    const group = ages.get(row.value) ?? [];
    group.push(row);
    ages.set(row.value, group);
  }
  const bands: Contribution[][] = [];
  let group: Contribution[] = [];
  for (const [, bucket] of [...ages].sort(([a], [b]) => a - b)) {
    group.push(...bucket);
    if (enoughPeople(group)) {
      bands.push(group);
      group = [];
    }
  }
  if (group.length) bands.at(-1)?.push(...group);
  return bands.length > 1 && bands.every(band =>
    band[0]!.value >= threshold || band.at(-1)!.value < threshold);
}

function isPublishable(rows: readonly Contribution[], metric: PublishedGeographicMetric, threshold = 10): boolean {
  if (metric === "delinquencyRate") {
    return (
      enoughPeople(rows.filter(({ value }) => value >= threshold)) &&
      enoughPeople(rows.filter(({ value }) => value < threshold)) &&
      safeDelinquencyCut(rows, threshold)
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
  threshold?: number,
) {
  const { groups, residual } = byLocation(rows, codeFor);
  const releasable = new Set<string>();
  for (const [code, group] of groups) {
    if (isPublishable(group, metric, threshold)) {
      releasable.add(code);
    } else {
      for (const row of group) residual.push(row);
    }
  }
  // Preserve a sufficiently large residual even if the exact parent total is known.
  while (residual.length && !isPublishable(residual, metric, threshold) && releasable.size) {
    const [additional] = [...releasable].sort(
      (a, b) => groups.get(a)!.length - groups.get(b)!.length || a.localeCompare(b),
    );
    releasable.delete(additional!);
    residual.push(...groups.get(additional!)!);
  }
  return { groups, releasable };
}

function publishInsuredTerritories(
  cells: GeographicAnalytics["cells"],
  people: ReadonlyMap<string, { states: Set<PortfolioState>; territories: Territory[] }>,
) {
  const populations = new Map<number, Contribution[]>();
  for (const [subject, { states, territories }] of people) {
    const statesOfResidence = new Set(territories.map(({ stateCode }) => stateCode));
    if (statesOfResidence.size !== 1) continue;
    const municipalities = new Set(territories.flatMap(({ municipalityCode }) => municipalityCode ?? []));
    const territory = {
      stateCode: territories[0]!.stateCode,
      municipalityCode: municipalities.size === 1 ? [...municipalities][0]! : null,
    };
    const mask = geographicScopeMask([...states]);
    const population = populations.get(mask) ?? [];
    population.push({ territory, subject, value: 1 });
    populations.set(mask, population);
  }

  // Disjoint membership groups prevent differences between overlapping DP-22 filters
  // from revealing the size of an otherwise suppressed group.
  const regions = new Map<string, { membership: number; count: number; released: boolean }[]>();
  function survey(
    population: Contribution[],
    note: (code: string, rows: readonly Contribution[], released: boolean) => void,
  ) {
    const national = isPublishable(population, "insured");
    note("BR", population, national);
    const states = protectComplement(population, (row) => row.territory?.stateCode, "insured");
    for (const [stateCode, group] of states.groups) {
      const stateReleased = national && states.releasable.has(stateCode);
      note(stateCode, group, stateReleased);
      const cities = protectComplement(group, (row) => row.territory?.municipalityCode, "insured");
      for (const [code, cityRows] of cities.groups) {
        note(code, cityRows, stateReleased && cities.releasable.has(code));
      }
    }
  }
  for (const [membership, population] of populations) {
    survey(population, (code, rows, released) => {
      const region = regions.get(code) ?? [];
      region.push({ membership, count: rows.length, released });
      regions.set(code, region);
    });
  }
  for (const mask of [1, 2, 4]) {
    const population = [...populations].flatMap(([membership, rows]) => membership & mask ? rows : []);
    survey(population, (code, rows, released) => {
      if (released) ((cells[code] ??= {})[mask] ??= {}).insured = rows.length;
    });
  }
  for (const [code, groups] of regions) {
    for (const mask of [3, 5, 6, 7]) {
      const selected = groups.filter(({ membership }) => Boolean(mask & membership));
      if (!selected.length || selected.some(({ released }) => !released)) continue;
      ((cells[code] ??= {})[mask] ??= {}).insured = selected.reduce((total, { count }) => total + count, 0);
    }
  }
}

export function deriveGeographicAnalytics(
  policies: readonly PolicySource[],
  referenceDate: string,
  verifiedInsured?: ReadonlyMap<string, string>,
  delinquencyDays = 10,
): GeographicAnalytics {
  const contributions = new Map(
    CONTRACT_STATES.map((state) => [
      state,
      { policies: [], capital: [], delinquencyRate: [] } as Record<
        (typeof metrics)[number],
        Contribution[]
      >,
    ]),
  );
  const seen = new Set<string>();
  const people = new Map<string, { states: Set<PortfolioState>; territories: Territory[] }>();
  for (const policy of policies) {
    if (!policy.policyNumber || seen.has(policy.policyNumber)) continue;
    seen.add(policy.policyNumber);
    const { proposta } = unwrapProposta(policy.proposal);
    const insured = insuredPart(proposta);
    const territory = findTerritory(insured);
    const subject = privacySubject(insured);
    if (subject && verifiedInsured?.get(policy.policyNumber) === subject) {
      const person = people.get(subject) ?? { states: new Set<PortfolioState>(), territories: [] };
      person.states.add(policy.state);
      if (territory) person.territories.push(territory);
      people.set(subject, person);
    }
    const rows = contributions.get(policy.state)!;
    rows.policies.push({ territory, subject, value: 1 });
    const capital = capitalCents(proposta);
    if (capital !== null) rows.capital.push({ territory, subject, value: capital });
    if (policy.state === "ATIVA" && policy.daysOverdue != null && Number.isSafeInteger(policy.daysOverdue)) {
      rows.delinquencyRate.push({
        territory,
        subject,
        value: policy.daysOverdue,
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
      const states = protectComplement(rows, (row) => row.territory?.stateCode, metric, delinquencyDays);
      const note = (code: string, group: readonly Contribution[], released: boolean) => {
        const byStatus = regions.get(code) ?? new Map();
        const total = metric === "delinquencyRate"
          ? group.filter(({ value }) => value >= delinquencyDays).length : sum(group);
        byStatus.set(1 << index, { sum: total, count: group.length, released });
        regions.set(code, byStatus);
      };

      for (const [stateCode, group] of states.groups) {
        const stateReleased = states.releasable.has(stateCode);
        note(stateCode, group, stateReleased);
        const cities = protectComplement(group, (row) => row.territory?.municipalityCode, metric, delinquencyDays);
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

  publishInsuredTerritories(cells, people);
  return { referenceDate, cells, delinquencyDays };
}
