import assert from "node:assert/strict";
import test from "node:test";

import { derivePortfolioProfile } from "../src/lib/analytics/portfolio-profile.ts";
import {
  selectProfessionRows,
  summarizePortfolioAge,
  summarizePortfolioProfessions,
  summarizePortfolioStatus,
} from "../src/lib/analytics/portfolio-profile-summary.ts";

const basic = { code: "BASICA", name: "Cobertura básica" };
const additional = { code: "ADICIONAL", name: "Cobertura adicional" };
const proposal = (...occupations) => ({
  itens: occupations.map((ocupacao) => ({ dados_item: { ocupacao } })),
});

function policy(occupations, overrides = {}) {
  return {
    numeroApolice: "apolice-sintetica-privada",
    state: "ATIVA",
    birthDate: "1980-11-28",
    coverageStartMonth: "2026-10",
    coverages: [basic],
    proposta: proposal(...occupations),
    ...overrides,
  };
}

function profile(...policies) {
  return derivePortfolioProfile(
    policies.map((record, index) => ({
      ...record,
      numeroApolice: `${record.numeroApolice}-${index}`,
    })),
    "2026-11-26",
  );
}

test("reconcilia sinônimos CBO e itens repetidos numa única observação por apólice", () => {
  const result = profile(
    policy([" médico   CLINICO ", "Clínico geral"], { coverages: [basic, basic, additional] }),
    policy([], {
      proposta: { endosso_A: { proposta_endosso_A: { proposta: proposal("Engenheiro civil") } } },
    }),
  );
  const { rows } = summarizePortfolioProfessions(result, ["ATIVA"], "code:BASICA");
  assert.deepEqual(
    rows.map(({ label, count, share }) => [label, count, share]),
    [
      ["Engenheiro civil", 1, 0.5],
      ["Médico clínico", 1, 0.5],
    ],
  );
  assert.equal(summarizePortfolioStatus(result, ["ATIVA"], null).total, 2);
  assert.equal(summarizePortfolioStatus(result, ["ATIVA"], "code:BASICA").total, 2);
  assert.equal(summarizePortfolioStatus(result, ["ATIVA"], "code:ADICIONAL").total, 1);
});

test("mantém texto irrestrito fora do payload e inclui apólices sem profissão classificada", () => {
  const result = profile(
    policy(["Advogado Telefone 99999-0000"]),
    policy(["Engenheiro civil", "Advogado"]),
    policy([" ", null]),
    policy(["Advogado"]),
  );
  const json = JSON.stringify(result);
  assert.doesNotMatch(json, /99999|apolice-sintetica|1980-11-28/);
  const summary = summarizePortfolioProfessions(result, ["ATIVA"], null);
  assert.equal(summary.total, 4);
  assert.equal(summary.classified, 1);
  assert.equal(summary.unrecognized, 1);
  assert.equal(summary.conflicting, 1);
  assert.deepEqual(
    summary.rows.map(({ label, count, share }) => [label, count, share]),
    [
      ["Não informado", 3, 0.75],
      ["Advogado", 1, 0.25],
    ],
  );
});

test("preserva ocupações genéricas declaradas e nunca atribui uma especialidade implícita", () => {
  const result = profile(
    policy(["MÉDICA"]),
    policy(["Médico clínico"]),
    policy(["Empresária"]),
    policy(["Advogada"]),
  );
  const { rows, classified } = summarizePortfolioProfessions(result, ["ATIVA"], null);
  assert.equal(classified, 4);
  assert.deepEqual(
    rows.map(({ label }) => label),
    ["Advogado", "Empresário(a)", "Médico clínico", "Médico(a)"],
  );
});

test("aplica cobertura, situações e meses de início de vigência ao mesmo denominador da posição atual", () => {
  const result = profile(
    policy(["Advogado"]),
    policy(["Advogado"], { state: "CANCELADA" }),
    policy(["Engenheiro civil"], { state: "CANCELADA", coverageStartMonth: "2026-09" }),
    policy(["Engenheiro civil"], { state: "CANCELADA", coverageStartMonth: null }),
    policy(["Engenheiro civil"], { state: "CANCELADA", coverages: [additional] }),
  );
  const summary = summarizePortfolioProfessions(result, ["CANCELADA"], "code:BASICA", {
    from: "2026-10-15",
    to: "2026-10-15",
  });
  assert.equal(summary.total, 1);
  assert.equal(summary.rows[0].label, "Advogado");
  assert.equal(summary.excludedWithoutCoverageStartMonth, 1);
  assert.equal(summarizePortfolioProfessions(result, [], null).total, 0);
  assert.equal(summarizePortfolioProfessions(result, ["CANCELADA"], null).total, 4);
  assert.equal(summarizePortfolioStatus(result, ["ATIVA", "CANCELADA"], null).total, 5);
});

test("a busca sem acentos e os limites do ranking preservam percentuais do total elegível", () => {
  const rows = Array.from({ length: 24 }, (_, index) => ({
    label: `Médico ${index}`,
    count: 1,
    share: 1 / 24,
  }));
  assert.equal(selectProfessionRows(rows, "", 10).length, 10);
  assert.equal(selectProfessionRows(rows, "medico", 5).length, 5);
  assert.equal(selectProfessionRows(rows, "medico", 20).length, 20);
  assert.equal(selectProfessionRows(rows, "medico", "all").length, 24);
  assert.equal(selectProfessionRows(rows, "medico 23", 5)[0].share, 1 / 24);
});

test("idade usa anos completos e separa cobertura, média, mediana e denominadores", () => {
  const result = profile(
    policy([], { birthDate: "1980-11-28" }),
    policy([], { birthDate: "1984-01-01" }),
    policy([], { birthDate: "1987-04-30" }),
    policy([], { birthDate: "1987-02-30" }),
    policy([], { birthDate: "1991-11-20", state: "SUSPENSA" }),
    policy([], { birthDate: "1900-01-01", coverages: [additional] }),
  );
  const age = summarizePortfolioAge(result, ["ATIVA"], "code:BASICA");
  assert.equal(age.total, 4);
  assert.equal(age.known, 3);
  assert.equal(age.missing, 1);
  assert.equal(age.mean, 42);
  assert.equal(age.median, 42);
  assert.equal(
    age.buckets.reduce((sum, row) => sum + row.count, 0),
    3,
  );
  assert.deepEqual(summarizePortfolioAge(result, [], null).buckets, []);
  const filtered = summarizePortfolioAge(result, ["ATIVA"], "code:BASICA", { min: 40, max: 49 });
  assert.equal(filtered.visible, 2);
  assert.equal(filtered.mean, 43.5);
  assert.equal(filtered.median, 43.5);
  assert.equal(
    filtered.buckets.reduce((sum, row) => sum + row.share, 0),
    2 / 3,
  );
});

test("participação por situação usa só as apólices no recorte vigente", () => {
  const result = profile(
    policy([]),
    policy([], { state: "CANCELADA" }),
    policy([], { state: "SUSPENSA" }),
  );
  assert.deepEqual(summarizePortfolioStatus(result, ["ATIVA", "SUSPENSA"], null).rows, [
    { state: "ATIVA", count: 1, share: 0.5 },
    { state: "SUSPENSA", count: 1, share: 0.5 },
  ]);
});
