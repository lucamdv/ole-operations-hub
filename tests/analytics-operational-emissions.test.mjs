import assert from "node:assert/strict";
import test from "node:test";
import * as operational from "../src/lib/analytics/operational-emissions.ts";

const monthRow = (month, values = {}) => ({
  month,
  label: month,
  apolices: 0,
  endossoAFatura: 0,
  endossoACorrecao: 0,
  endossoC: 0,
  ...values,
});
const bounds = { from: "2026-03-25", to: "2026-04-02" };

test("emissões agregam meses que interceptam o período, preservando pilhas e total da seleção", () => {
  const rows = [
    monthRow("2026-02", { apolices: 100 }),
    monthRow("2026-03", { apolices: 6, endossoAFatura: 8, endossoACorrecao: 4 }),
    monthRow("2026-04", { apolices: 8, endossoACorrecao: 2, endossoC: 3, endossoD: 1 }),
  ];
  const result = operational.deriveOperationalIssuance(
    rows,
    bounds,
    "quarter",
    "endorsement",
    "all",
  );
  assert.deepEqual(
    result.series.map(({ period, total }) => [period, total]),
    [
      ["2026-T1", 12],
      ["2026-T2", 6],
    ],
  );
  assert.deepEqual(result.categories, [
    "endossoAFatura",
    "endossoACorrecao",
    "endossoC",
    "endossoD",
  ]);
  assert.equal(result.total, 18);
});

test("emissões de fatura e correção preservam a classificação existente e filtros separados", () => {
  const rows = [monthRow("2026-04", { apolices: 8, endossoAFatura: 2, endossoACorrecao: 4 })];
  const [invoice, correction] = ["endossoAFatura", "endossoACorrecao"].map((type) =>
    operational.deriveOperationalIssuance(rows, bounds, "year", "endorsement", type),
  );
  assert.equal(invoice.total, 2);
  assert.equal(correction.total, 4);
  assert.deepEqual(correction.categories, ["endossoACorrecao"]);
});

test("correções usam somente o recorte de emissão e a situação atual explicitamente selecionada", () => {
  const rows = [
    { state: "ATIVA", correctionMonths: ["2026-03", "2026-04", "2026-05"] },
    { state: "ATIVA", correctionMonths: ["2026-02"] },
    { state: "SUSPENSA", correctionMonths: [] },
    { state: "CANCELADA", correctionMonths: ["2026-04"] },
    { state: null, correctionMonths: ["2026-04"] },
  ];
  const result = operational.deriveOperationalCorrections(rows, bounds, ["ATIVA"], "all");
  assert.deepEqual(
    result.buckets.map(({ min, count }) => [min, count]),
    [
      [0, 1],
      [1, 0],
      [2, 1],
    ],
  );
  assert.equal(result.totalPolicies, 2);
  assert.equal(result.totalCorrections, 2);
  assert.equal(
    operational.deriveOperationalCorrections(rows, bounds, ["ATIVA"], "2-4").totalPolicies,
    1,
  );
  assert.equal(operational.deriveOperationalCorrections(rows, bounds, [], "all").totalPolicies, 0);
  assert.equal(
    operational.deriveOperationalCorrections(rows, bounds, undefined, "all").totalPolicies,
    5,
  );
});
