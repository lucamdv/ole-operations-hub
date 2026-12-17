import assert from "node:assert/strict";
import test from "node:test";
import * as operational from "../src/lib/analytics/operational-audit.ts";

const run = (id, date, audited, rejected, changes = {}) => ({
  id,
  created_at: date,
  data_auditoria: date,
  status: "success",
  status_geral: rejected ? "ALERTA" : "SUCESSO",
  total_processado: audited,
  aprovados: audited - rejected,
  reprovados: rejected,
  raw: {},
  ...changes,
});

const finding = (
  run_id,
  apolice,
  tipo_erro = "GAP DE DIA",
  endosso = "000001",
  nivel = "ERRO",
) => ({
  run_id,
  apolice,
  tipo_erro,
  endosso,
  nivel,
});

const bounds = { from: "2026-11-01", to: "2026-12-31" };
const report = (runs, findings, scope = {}, ignores = []) =>
  operational.deriveOperationalAudit(runs, findings, ignores, {
    ...bounds,
    granularity: "month",
    ...scope,
  });

test("taxa calcula o total ponderado de apólices efetivamente auditadas por execução", () => {
  const result = report(
    [
      run("one", "2026-11-05T09:00:00Z", 2, 1),
      run("two", "2026-12-05T09:00:00Z", 8, 1, {
        status_geral: "PARCIAL",
        raw: { resumo: { total_candidatas: 99, total_excluidas: 88, total_ignoradas: 3 } },
      }),
      run("failed", "2026-12-09T09:00:00Z", 42, 30, { status: "error" }),
    ],
    [finding("one", "001"), finding("two", "001"), finding("failed", "002")],
  ).rate;
  assert.equal(result.total.audited, 10);
  assert.equal(result.total.inconsistent, 2);
  assert.equal(result.total.ratePercent, 20);
  assert.equal(result.total.partialRuns, 1);
  assert.equal(result.total.skippedRuns, 1);
  assert.deepEqual(
    result.periods.map((row) => [row.period, row.ratePercent]),
    [
      ["2026-11", 50],
      ["2026-12", 12.5],
    ],
  );
});

test("filtros contam uma vez cada apólice com achado correspondente na execução", () => {
  const result = report(
    [run("one", "2026-11-05T09:00:00Z", 10, 3)],
    [
      finding("one", "001"),
      finding("one", "001"),
      finding("one", "001", "GAP DE DIA", "000002"),
      finding("one", "002", "GAP DE DIA", null, "ALERTA"),
      finding("one", "003", "PRÊMIO FORA DO PADRÃO"),
    ],
    { severity: "erro", occurrenceType: "GAP DE DIA" },
  ).rate.total;
  assert.equal(result.audited, 10);
  assert.equal(result.inconsistent, 1);
  assert.equal(result.ratePercent, 10);
  assert.equal(result.occurrences, 2);
  assert.equal(result.findingsPerAudit, 0.2);
});

test("contadores inconciliáveis e cobertura de achados incompleta não viram zero", () => {
  const runs = [
    run("invalid", "2026-11-05T09:00:00Z", 2, 1, { aprovados: 2 }),
    run("missing", "2026-12-05T09:00:00Z", 10, 2),
  ];
  const findings = [finding("missing", "001")];
  const overall = report(runs, findings).rate.total;
  assert.equal(overall.ratePercent, 20);
  assert.equal(overall.occurrences, null);
  assert.equal(overall.skippedRuns, 1);
  const filtered = report(runs, findings, { severity: "erro" }).rate.total;
  assert.equal(filtered.ratePercent, null);
  assert.equal(filtered.skippedRuns, 2);
});

test("execuções sem apólices e recortes sem execução não são exibidos como 0%", () => {
  const empty = report([run("one", "2026-11-05T09:00:00Z", 0, 0)], []).rate.total;
  const zero = report([run("one", "2026-11-05T09:00:00Z", 2, 0)], []).rate.total;
  assert.equal(empty.ratePercent, null);
  assert.equal(zero.ratePercent, 0);
  assert.equal(report([], []).rate.total.ratePercent, null);
});

test("recorte civil de Fortaleza mantém data efetiva sem horário e respeita a virada UTC", () => {
  const result = report(
    [
      run("one", "2026-11-01", 10, 0),
      run("two", "2026-11-01T02:59:59Z", 7, 0),
      run("three", "2026-11-01T03:00:00Z", 3, 0),
    ],
    [],
    { to: "2026-11-01", granularity: "week" },
  ).rate;
  assert.equal(result.total.audited, 13);
  assert.equal(result.periods[0].period, "2026-10-26");
});

test("reincidência segue histórico anterior ao recorte, exceções e deduplicação operacional", () => {
  const runs = [
    run("before", "2026-10-03T09:00:00Z", 8, 1),
    run("one", "2026-11-05T09:00:00Z", 8, 3),
    run("two", "2026-11-19T09:00:00Z", 8, 1),
    run("three", "2026-12-06T09:00:00Z", 8, 1),
  ];
  const findings = [
    finding("before", "historical-only", undefined, null, "ALERTA"),
    finding("one", "private001"),
    finding("two", "private001"),
    finding("one", "private002", "COBERTURA INATIVA"),
    finding("one", "private003"),
    finding("three", "private002", "COBERTURA INATIVA"),
  ];
  const result = report(runs, findings, { severity: "erro" }, [
    { apolice: "private003", tipo_erro: null },
  ]).recurrence;
  assert.equal(result.total, 1);
  assert.equal(result.runs, 3);
  assert.deepEqual(
    result.periods.map((row) => [row.period, row.total]),
    [
      ["2026-11", 1],
      ["2026-12", 1],
    ],
  );
  assert.deepEqual(
    result.categories.filter((row) => row.total > 0),
    [{ category: "VIGENCIA", total: 1 }],
  );
  assert.equal(JSON.stringify(result).includes("private"), false);
});

test("nomes livres dos achados ficam no servidor e são agregados em Outros tipos", () => {
  const result = report(
    [run("one", "2026-11-05T09:00:00Z", 6, 1)],
    [finding("one", "private001", "private error")],
    { occurrenceType: "other" },
  );
  assert.equal(result.rate.total.inconsistent, 1);
  assert.equal(JSON.stringify(result).includes("private"), false);
});

test("um envelope de erro técnico exige descartar os contadores mesmo com status success", () => {
  const result = report(
    [run("broken", "2026-11-05T09:00:00Z", 6, 1, { raw: { error: "technical failure" } })],
    [finding("broken", "001")],
  );
  assert.equal(result.rate.total.ratePercent, null);
  assert.equal(result.rate.total.skippedRuns, 1);
  assert.equal(result.recurrence.runs, 0);
});

test("reincidência sinaliza execução com histórico de achados inconciliável", () => {
  const result = report([run("missing", "2026-11-05T09:00:00Z", 10, 2)], [finding("missing", "001")]);
  assert.equal(result.recurrence.partialRuns, 1);
});
