import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  deriveGeographicAnalytics,
  readPolicyTerritory,
} from "../src/lib/analytics/geography.server.ts";
import { readGeographicMetric } from "../src/lib/analytics/geography.ts";
import {
  geographicStates,
  geographicMunicipalities,
} from "../src/lib/analytics/geography-catalog.ts";

const position = "2026-11-26";
const active = ["ATIVA"];

function validSyntheticCpf(number) {
  const digits = String(970_000_000 + number)
    .split("")
    .map(Number);
  for (let weight = 10; weight <= 11; weight += 1) {
    const rest = digits.reduce((sum, digit, index) => sum + digit * (weight - index), 0) % 11;
    digits.push(rest < 2 ? 0 : 11 - rest);
  }
  return digits.join("");
}

function policy(
  index,
  { state = "ATIVA", status, city = "Fortaleza", uf = "CE", usd = "100.05", cpf = index } = {},
) {
  return {
    policyNumber: `POLICY-${index}`,
    state,
    daysOverdue: status === "INADIMPLENTE" ? 15 : status ? 0 : undefined,
    proposal: {
      partes: [
        {
          papel_parte: "Segurado",
          documentos_identificacao: [
            { tipo_identificacao: "CPF", valor_identificacao: validSyntheticCpf(cpf) },
          ],
          enderecos: [
            {
              tipo_endereco: "RESIDENCIAL",
              pais: "Brasil",
              estado: uf,
              cidade: city,
              rua: "SENSITIVE_STREET",
              bairro: "SENSITIVE_DISTRICT",
            },
          ],
        },
      ],
      limite_maximo_apolice: { moeda_limite_total: "USD", valor_limite_total: usd },
      itens: [
        {
          coberturas: [
            { limites: [{ moeda_limite_cobertura: "USD", valor_limite_cobertura: "5000" }] },
          ],
        },
      ],
    },
  };
}

const policies = (count, first = 1, options) =>
  Array.from({ length: count }, (_, i) => policy(i + first, options));

test("reconhece território municipal IBGE na UF, apenas da parte segurada e bem definida", () => {
  const source = policy(1, { city: "Sao Paulo", uf: "São Paulo" }).proposal;
  source.partes.unshift({
    papel_parte: "CORRETOR",
    enderecos: [{ estado: "CE", cidade: "Fortaleza" }],
  });
  source.partes[1].enderecos.push({
    tipo_endereco: "COMERCIAL",
    estado: "CE",
    cidade: "Fortaleza",
  });
  assert.deepEqual(readPolicyTerritory(source), { stateCode: "35", municipalityCode: "3550308" });
  source.partes[1].enderecos.push({
    tipo_endereco: "RESIDENCIAL",
    estado: "SP",
    cidade: "Campinas",
  });
  assert.deepEqual(readPolicyTerritory(source), { stateCode: "35", municipalityCode: null });
  assert.deepEqual(readPolicyTerritory(policy(2, { city: "Bom Jesus", uf: "PI" }).proposal), {
    stateCode: "22",
    municipalityCode: "2201903",
  });
  assert.deepEqual(readPolicyTerritory(policy(3, { city: "Bom Jesus", uf: "RS" }).proposal), {
    stateCode: "43",
    municipalityCode: "4302303",
  });
  source.partes[1].enderecos = [{ pais: "EUA", estado: "CE", cidade: "Fortaleza" }];
  assert.equal(readPolicyTerritory(source), null);
});

test("agrega apólices e limite máximo USD uma vez e só serializa agregados publicáveis", () => {
  const source = policies(5);
  const duplicates = [...source, source[0]];
  const geo = deriveGeographicAnalytics(duplicates, position);
  assert.equal(geo.referenceDate, position);
  assert.equal(readGeographicMetric(geo, "23", "policies", active), 5);
  assert.equal(readGeographicMetric(geo, "2304400", "capital", active), 50025);
  const serialized = JSON.stringify(geo);
  assert.doesNotMatch(
    serialized,
    /POLICY|SENSITIVE|97000000|district|cpf|insured|coverage|coordinates/i,
  );
});

test("apólices repetidas do mesmo titular não passam pelo limiar de pessoas", () => {
  const geo = deriveGeographicAnalytics(policies(9, 1, { cpf: 1 }), position);
  assert.equal(readGeographicMetric(geo, "23", "policies", active), null);
  assert.equal(readGeographicMetric(geo, "2304400", "capital", active), null);
});

test("mapa de segurados deduplica apólices e composições de situação sem divulgar a identidade", () => {
  const source = [...policies(5), ...Array.from({ length: 5 }, (_, i) => policy(i + 21, { cpf: i + 1, state: "CANCELADA" })), policy(42, { cpf: 1 })];
  const identities = new Map(source.map(({ policyNumber, proposal }) => [policyNumber, proposal.partes[0].documentos_identificacao[0].valor_identificacao]));
  const geo = deriveGeographicAnalytics(source, position, identities);
  assert.equal(readGeographicMetric(geo, "BR", "insured", active), 5);
  assert.equal(readGeographicMetric(geo, "23", "insured", active), 5);
  assert.equal(readGeographicMetric(geo, "2304400", "insured", ["ATIVA", "CANCELADA"]), 5);
  assert.doesNotMatch(JSON.stringify(geo), /POLICY|97000000|SENSITIVE/);
});

test("uma pessoa aparece no país, na UF e na cidade sem liberar métricas protegidas", () => {
  const source = policies(1);
  const identities = new Map(source.map(({ policyNumber, proposal }) => [policyNumber, proposal.partes[0].documentos_identificacao[0].valor_identificacao]));
  const geo = deriveGeographicAnalytics(source, position, identities);
  for (const code of ["BR", "23", "2304400"]) {
    assert.equal(readGeographicMetric(geo, code, "insured", active), 1);
    for (const metric of ["capital", "policies", "delinquencyRate"]) {
      assert.equal(readGeographicMetric(geo, code, metric, active), null);
    }
  }
  assert.doesNotMatch(JSON.stringify(geo), /POLICY|97000000|cpf/i);
});

test("mapa de segurados preserva validação de identidade e conflito de território", () => {
  const source = [...policies(6), policy(21, { cpf: 1, city: "Sobral" }), policy(22, { cpf: 2, uf: "SP", city: "São Paulo" })];
  const identities = new Map(source.map(({ policyNumber, proposal }) => [policyNumber, proposal.partes[0].documentos_identificacao[0].valor_identificacao]));
  const geo = deriveGeographicAnalytics(source, position, identities);
  assert.equal(readGeographicMetric(geo, "23", "insured", active), 5);
  assert.equal(readGeographicMetric(geo, "2304400", "insured", active), 4);
  assert.equal(readGeographicMetric(geo, "35", "insured", active), null);
  assert.equal(readGeographicMetric(geo, "23", "insured", []), null);
  assert.equal(readGeographicMetric(deriveGeographicAnalytics(source, position), "23", "insured", active), null);
});

test("mapa conta uma vez o segurado presente em duas situações", () => {
  const source = [...policies(6), ...policies(5, 21, { state: "CANCELADA" }), policy(42, { cpf: 1, state: "CANCELADA" })];
  const identities = new Map(source.map(({ policyNumber, proposal }) => [policyNumber, proposal.partes[0].documentos_identificacao[0].valor_identificacao]));
  const geo = deriveGeographicAnalytics(source, position, identities);
  assert.equal(readGeographicMetric(geo, "2304400", "insured", active), 6);
  assert.equal(readGeographicMetric(geo, "2304400", "insured", ["CANCELADA"]), 6);
  assert.equal(readGeographicMetric(geo, "2304400", "insured", ["ATIVA", "CANCELADA"]), 11);
});

test("as oito combinações de situação reagem a pequenas células e não recuperam grupo por diferença", () => {
  const geo = deriveGeographicAnalytics(
    [
      ...policies(5),
      ...policies(3, 21, { state: "SUSPENSA" }),
      ...policies(6, 41, { state: "CANCELADA" }),
    ],
    position,
  );
  for (let mask = 0; mask < 8; mask += 1) {
    const states = ["ATIVA", "SUSPENSA", "CANCELADA"].filter((_, i) => mask & (1 << i));
    const expected = mask === 0 || mask & 2 ? null : (mask & 1 ? 5 : 0) + (mask & 4 ? 6 : 0);
    assert.equal(readGeographicMetric(geo, "23", "policies", states), expected, `mask ${mask}`);
  }
});

test("suprime município adicional quando o agregado estadual pode revelar grupo pequeno", () => {
  const geo = deriveGeographicAnalytics(
    [...policies(8), ...policies(5, 21, { city: "Sobral" }), ...policies(1, 41, { city: "Crato" })],
    position,
  );
  assert.equal(readGeographicMetric(geo, "23", "policies", active), 14);
  assert.equal(readGeographicMetric(geo, "2304400", "policies", active), 8);
  assert.equal(readGeographicMetric(geo, "2312908", "policies", active), null);
  assert.equal(readGeographicMetric(geo, "2304202", "policies", active), null);
});

test("suprime UF adicional e seus filhos quando a diferença nacional isola uma célula pequena", () => {
  const geo = deriveGeographicAnalytics(
    [
      ...policies(8),
      ...policies(5, 21, { city: "São Paulo", uf: "SP" }),
      ...policies(1, 41, { city: "Curitiba", uf: "PR" }),
    ],
    position,
  );
  assert.equal(readGeographicMetric(geo, "23", "policies", active), 8);
  assert.equal(readGeographicMetric(geo, "35", "policies", active), null);
  assert.equal(readGeographicMetric(geo, "3550308", "policies", active), null);
  assert.equal(readGeographicMetric(geo, "41", "policies", active), null);
});

test("taxa mostra a fração ativa somente se ambos os grupos alcançam o limiar", () => {
  const normal = policies(6, 1, { status: "PAGA" });
  const delinquent = policies(5, 21, { status: "INADIMPLENTE" });
  const suspended = policies(5, 41, { state: "SUSPENSA", status: "SUSPENSA" });
  const geo = deriveGeographicAnalytics([...normal, ...delinquent, ...suspended], position);
  assert.equal(readGeographicMetric(geo, "23", "delinquencyRate", active), 5 / 11);
  assert.equal(readGeographicMetric(geo, "23", "delinquencyRate", ["SUSPENSA"]), null);
  assert.equal(readGeographicMetric(geo, "23", "delinquencyRate", ["ATIVA", "SUSPENSA"]), 5 / 11);
  const sparse = deriveGeographicAnalytics([...normal, ...delinquent.slice(0, 1)], position);
  assert.equal(readGeographicMetric(sparse, "23", "delinquencyRate", active), null);
});

test("população residente oficial é independente da seleção contratual", () => {
  const br = Object.values(geographicStates).reduce((sum, state) => sum + state.population, 0);
  assert.equal(br, 214_211_951);
  assert.equal(geographicMunicipalities["5101837"].name, "Boa Esperança do Norte");
  assert.equal(readGeographicMetric(undefined, "23", "population", []), 9_302_211);
});

test("inadimplência geográfica usa a régua escolhida e protege diferenças entre limiares", () => {
  const source = [0, 7, 12, 18, 35].flatMap((daysOverdue, group) =>
    policies(5, group * 10 + 1).map(p => ({...p, daysOverdue})));
  for (const [days, delinquent] of [[5, 20], [10, 15], [15, 10], [30, 5]]) {
    const g = deriveGeographicAnalytics(source, position, undefined, days);
    assert.equal(g.delinquencyDays, days);
    assert.equal(readGeographicMetric(g, "2304400", "delinquencyRate", active), delinquent / 25);
  }
  const sparse = [...source, { ...policy(61), daysOverdue: 14 }];
  assert.equal(readGeographicMetric(deriveGeographicAnalytics(sparse, position, undefined, 15), "23", "delinquencyRate", active), null);
});

test("o enquadramento de Teresina inclui malhas públicas de municípios próximos de outra UF", async () => {
  const { municipalContextBounds, shapesInBounds } =
    await import("../src/lib/analytics/geography-viewport.ts");
  const mesh = (code) =>
    JSON.parse(
      readFileSync(new URL(`../public/analytics-geography/${code}.json`, import.meta.url)),
    );
  const teresina = mesh("22").find(([code]) => code === "2211001");
  const context = municipalContextBounds(teresina[2]);
  const stateCodes = shapesInBounds(mesh("BR"), context).map(([code]) => code);
  assert.ok(stateCodes.includes("21"), "Maranhão");
  assert.ok(stateCodes.includes("22"), "Piauí");
  assert.ok(!stateCodes.includes("35"), "São Paulo é distante");
  const cityCodes = shapesInBounds(mesh("21"), context).map(([code]) => code);
  assert.ok(cityCodes.includes("2112209"), "Timon");
  assert.ok(!cityCodes.includes("2111300"), "São Luís é distante");
});

test("o zoom conserva a coordenada sob a pinça e limita o afastamento", async () => {
  const { moveMapCamera, mapView } = await import("../src/lib/analytics/geography-viewport.ts");
  const base = [0, 0, 600, 400];
  const anchor = { x: 0.25, y: 0.65 };
  const nextAnchor = { x: 0.29, y: 0.69 };
  const adjusted = moveMapCamera(base, { x: 0, y: 0, zoom: 1 }, 2, anchor, nextAnchor);
  const [left, top, width, height] = mapView(base, adjusted);
  assert.ok(Math.abs(left + nextAnchor.x * width - anchor.x * base[2]) < 0.0001);
  assert.ok(Math.abs(top + nextAnchor.y * height - anchor.y * base[3]) < 0.0001);
  const zoomOut = moveMapCamera(base, adjusted, 0.001, anchor, anchor);
  assert.equal(zoomOut.zoom, 0.78);
});
