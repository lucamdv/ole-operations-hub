import assert from "node:assert/strict";
import test from "node:test";
import { projectNextBilling, readBillingSchedule } from "../src/lib/analytics/billing-schedule.ts";

function document(description, emittedAt, proposal = {}) {
  return {
    endosso_A: {
      data_emissao: emittedAt,
      proposta_endosso_A: { descricao_motivo_endosso: description, proposta: proposal },
    },
  };
}

function observation(
  start,
  end,
  dueDate,
  { cadence = "mensal", pricingDate = start, ...options } = {},
) {
  return readBillingSchedule(
    document(`Fatura ${cadence} referente ao período de [${start}] até [${end}].`, pricingDate),
    dueDate,
    options,
  );
}

test("extrai o período faturado da descrição e a emissão efetiva no fuso de Fortaleza", () => {
  const raw = document(
    "FATURA MENSAL referente ao período de [2028-06-01] até [2028-07-01].",
    "2028-06-01T02:30:00.000Z",
    { datas: { assinatura: "2028-05-29", fim_vigencia: "2030-06-01" } },
  );
  const result = readBillingSchedule(JSON.stringify(raw), "2028-06-02");
  assert.deepEqual(result, {
    period: {
      cadence: "monthly",
      start: "2028-06-01",
      endExclusive: "2028-07-01",
      source: "description",
    },
    emissionDate: "2028-05-31",
    dueDate: "2028-06-02",
    dueOffsetDays: 1,
    excludeFromLearning: false,
  });
});

test("datas de assinatura e registro de origem não substituem emissão efetiva", () => {
  const result = readBillingSchedule(
    document("Fatura mensal referente ao período de [2028-06-01] até [2028-07-01].", undefined, {
      data_emissao: "2028-06-04",
      datas: { assinatura: "2028-05-30" },
    }),
    "2028-06-03",
  );
  assert.equal(result.emissionDate, null);
  assert.equal(result.dueDate, "2028-06-03");
});

test("usa vigência estruturada de coberturas concordantes quando a cadência está comprovada", () => {
  const coverage = {
    datas: {
      inicio_vigencia_cobertura: "2028-11-01",
      fim_vigencia_cobertura: "2028-12-01",
    },
  };
  const raw = document("Fatura mensal", "2028-11-01T08:00:00-03:00", {
    datas: { inicio_vigencia: "2028-01-01", fim_vigencia: "2030-01-01" },
    itens: [{ coberturas: [coverage, coverage] }],
  });
  assert.deepEqual(readBillingSchedule(raw).period, {
    cadence: "monthly",
    start: "2028-11-01",
    endExclusive: "2028-12-01",
    source: "coverage",
  });
});

test("vigência global isolada não estabelece o período de faturamento", () => {
  const raw = document("Fatura mensal", "2028-06-01", {
    datas: { inicio_vigencia: "2028-06-01", fim_vigencia: "2030-06-01" },
  });
  assert.equal(readBillingSchedule(raw).period, null);
});

test("ignora período descrito com data impossível, sem apagar o vencimento registrado", () => {
  const result = observation("2029-02-29", "2029-03-29", "2029-02-27");
  assert.equal(result.period, null);
  assert.equal(result.dueDate, "2029-02-27");
});

test("datas de faturamento declaradas e incompatíveis não sustentam renovação", () => {
  const history = [
    observation("2028-05-03", "2028-06-03", "2028-05-03"),
    observation("2028-05-03", "2028-06-04", "2028-05-03"),
  ];
  assert.equal(projectNextBilling({ history, asOf: "2028-06-01", premiumUsdCents: 1234 }), null);
});

test("renova no limite do último período e aprende vencimento apenas da própria apólice", () => {
  const history = [
    observation("2028-05-28", "2028-06-28", "2028-05-30"),
    observation("2028-06-28", "2028-07-28", "2028-06-30"),
  ];
  assert.deepEqual(projectNextBilling({ history, asOf: "2028-07-20", premiumUsdCents: 12345 }), {
    cadence: "monthly",
    start: "2028-07-28",
    endExclusive: "2028-08-28",
    emission: { date: "2028-07-28", source: "policy_history" },
    due: { date: "2028-07-30", source: "policy_history" },
    premiumUsdCents: 12345,
  });
});

test("regra de vencimento comprovada prevalece sobre o padrão histórico", () => {
  const history = [
    observation("2028-05-28", "2028-06-28", "2028-05-30"),
    observation("2028-06-28", "2028-07-28", "2028-06-30"),
  ];
  const next = projectNextBilling({
    history,
    asOf: "2028-07-20",
    premiumUsdCents: 12345,
    provenOffsets: { emissionDays: -1, dueDays: 5 },
  });
  assert.deepEqual(next.emission, { date: "2028-07-27", source: "rule" });
  assert.deepEqual(next.due, { date: "2028-08-02", source: "rule" });
  assert.equal(history[1].dueDate, "2028-06-30");
});

test("preserva vencimento anterior à vigência e evita aprender com esse intervalo", () => {
  const pastDue = observation("2028-08-31", "2028-10-01", "2028-08-30");
  assert.equal(pastDue.dueDate, "2028-08-30");
  assert.equal(pastDue.dueOffsetDays, -1);
  const history = [
    observation("2028-06-30", "2028-07-31", "2028-07-01"),
    observation("2028-07-31", "2028-08-31", "2028-08-01"),
    pastDue,
  ];
  const next = projectNextBilling({ history, asOf: "2028-09-26", premiumUsdCents: 12345 });
  assert.equal(next.start, "2028-10-01");
  assert.equal(next.endExclusive, "2028-11-01");
  assert.deepEqual(next.due, { date: "2028-10-02", source: "policy_history" });
});

test("vencimento de documento marcado como exceção fica disponível e não interfere na inferência", () => {
  const anomaly = observation("2028-09-02", "2028-10-02", "2028-09-18", {
    excludeFromLearning: true,
  });
  const history = [
    observation("2028-07-02", "2028-08-02", "2028-07-02"),
    observation("2028-08-02", "2028-09-02", "2028-08-02"),
    anomaly,
  ];
  assert.equal(anomaly.dueDate, "2028-09-18");
  const next = projectNextBilling({ history, asOf: "2028-09-26", premiumUsdCents: 12345 });
  assert.deepEqual(next.due, { date: "2028-10-02", source: "policy_history" });
});

test("parcelas de um mesmo período não são duas observações independentes", () => {
  const period = observation("2028-04-21", "2028-05-21", "2028-04-22");
  const next = projectNextBilling({
    history: [period, period],
    asOf: "2028-05-04",
    premiumUsdCents: 12345,
  });
  assert.equal(next.start, "2028-05-21");
  assert.equal(next.emission, null);
  assert.equal(next.due, null);
});

test("vencimentos discordantes não definem um padrão histórico", () => {
  const history = [
    observation("2028-05-28", "2028-06-28", "2028-05-30"),
    observation("2028-06-28", "2028-07-28", "2028-06-29"),
  ];
  const next = projectNextBilling({ history, asOf: "2028-07-20", premiumUsdCents: 12345 });
  assert.equal(next.due, null);
});

test("renovação não salta períodos quando o limite conhecido já passou", () => {
  const history = [observation("2028-05-21", "2028-06-21", "2028-05-22")];
  assert.equal(projectNextBilling({ history, asOf: "2028-08-01", premiumUsdCents: 12345 }), null);
});

test("emissão futura não serve de evidência na posição consultada", () => {
  const history = [observation("2028-10-01", "2028-11-01", "2028-10-04")];
  assert.equal(projectNextBilling({ history, asOf: "2028-09-01", premiumUsdCents: 12345 }), null);
});

for (const [start, boundary, projectedEnd] of [
  ["2028-01-29", "2028-02-29", "2028-03-29"],
  ["2028-12-28", "2029-01-28", "2029-02-28"],
  ["2028-12-31", "2029-01-31", "2029-03-01"],
  ["2028-07-31", "2028-08-31", "2028-10-01"],
]) {
  test(`continua de ${boundary} até a próxima extremidade esperada ${projectedEnd}`, () => {
    const history = [observation(start, boundary, start)];
    const next = projectNextBilling({ history, asOf: boundary, premiumUsdCents: 12345 });
    assert.equal(next.start, boundary);
    assert.equal(next.endExclusive, projectedEnd);
  });
}

test("renovação anual prevê prêmio integral no próximo período e conserva a fronteira bissexta", () => {
  const history = [observation("2027-03-01", "2028-02-29", "2027-03-02", { cadence: "anual" })];
  const next = projectNextBilling({
    history,
    asOf: "2028-02-25",
    premiumUsdCents: 142801,
    provenOffsets: { emissionDays: 0 },
  });
  assert.deepEqual(next, {
    cadence: "annual",
    start: "2028-02-29",
    endExclusive: "2029-03-01",
    emission: { date: "2028-02-29", source: "rule" },
    due: null,
    premiumUsdCents: 142801,
  });
});
