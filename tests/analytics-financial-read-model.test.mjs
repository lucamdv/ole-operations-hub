import assert from "node:assert/strict";
import test from "node:test";
import { buildFinancialReadModel } from "../src/lib/analytics/financial-read-model.ts";
import * as forecastStore from "../src/lib/analytics/receipt-forecast-store.server.ts";
import { derivePaymentTime } from "../src/lib/analytics/payment-time.ts";

const policy = "123456789012345678901234000000";
const principal = (cents = 100) => ({
  pagamento: {
    parcelas: [
      {
        numero_parcela: "1",
        composicao_premio_parcela: [{ moeda_premio: "USD", valor_premio: cents }],
      },
    ],
  },
});
const doc = (seq) => policy.slice(0, -6) + seq;
const replacement = (seq, prior) => ({
  numero_apolice: policy,
  numero_endosso: seq,
  proposta: {
    endosso_A: {
      data_emissao: "2026-11-05T10:00:00-03:00",
      proposta_endosso_A: {
        descricao_motivo_endosso: `Emite o endosso, substituindo o documento nº ${doc(prior)}.`,
        proposta: principal(),
      },
    },
  },
});
const cancellation = (seq, target) => ({
  numero_apolice: policy,
  numero_endosso: seq,
  proposta: {
    endosso_C: {
      proposta_endosso_C: {
        numero_endosso_cancelado: target,
        tipo_cancelamento: "SUBSTITUICAO",
      },
    },
  },
});
const billing = (seq, status, date, changes = {}) => ({
  id: `billing-${seq}`,
  numero_apolice: policy,
  numero_endosso: seq,
  numero_parcela: "1",
  status_pagamento: status,
  situacao_emissao: "Ativa",
  data_quitacao: date,
  data_vencimento: "2026-11-20",
  valor_total: 100,
  ...changes,
});
const options = {
  asOf: "2026-11-26",
  thresholdDays: 10,
  policyStatuses: new Map([[policy, "PAGA"]]),
};
const policies = [{ numero_apolice: policy, proposta: principal() }];

test("TMP consome a mesma transferência conciliada e preserva emissão e quitação da obrigação de origem", () => {
  const original = { numero_apolice: policy, numero_endosso: "000000", proposta: principal(),
    data_emissao_original: "2026-10-30T18:30:00Z" };
  const invoice = { numero_apolice: policy, numero_endosso: "000001", proposta: { endosso_A: {
    data_emissao: "2026-11-01T08:00:00Z", proposta_endosso_A: {
      descricao_motivo_endosso: "Fatura mensal [2026-11-01] até [2026-12-01]", proposta: principal(),
    },
  } } };
  const endo = [original, invoice, cancellation("000002", "000001"), replacement("000003", "000001")];
  const rows = [billing("000000", "Total", "2026-10-31T18:30:00Z", { data_vencimento: "2026-10-20" }),
    billing("000001", "Total", "2026-11-02T08:00:00Z"),
    billing("000003", "Total", "2026-11-05T18:30:00Z"),
    billing("000004", "Aberta", null)];
  const result = buildFinancialReadModel(policies, endo, rows, options);
  assert.equal(result.receipts.days.reduce((sum, day) => sum + day.payments, 0), 2);
  const tmp = derivePaymentTime(result.paymentTime, { cadence: "monthly" });
  assert.equal(tmp.summary.analyzed, 2);
  assert.equal(tmp.summary.meanDays, 1);
  assert.equal(tmp.summary.excluded, 0);
  assert.equal(derivePaymentTime(result.paymentTime, { perspective: "recurring" }).summary.meanDays, 1);
  assert.doesNotMatch(JSON.stringify(result.paymentTime), /billing-|123456789012345678901234|2026-11-02T/);
});

test("C revisado com emissão posterior à sucessora preserva a baixa original sem identificador financeiro", () => {
  const successor = replacement("000001", "000000");
  successor.proposta.endosso_A.proposta_endosso_A.descricao_motivo_endosso =
    "Vigência reduzida, prêmio já quitado preservado.";
  const endorsements = [successor, cancellation("000002", "000000")];
  const rows = [
    billing("000000", "Total", "2026-10-31T18:30:00Z"),
    billing("000001", "Total", "2026-11-05T18:30:00Z"),
  ];
  const approved = new Map([[
    `${policy.slice(0, -6)}:000001`,
    { predecessorNumber: "000000", cancellationNumber: "000002" },
  ]]);
  const result = buildFinancialReadModel(policies, endorsements, rows, {
    ...options,
    approvedPredecessors: approved,
  });
  assert.deepEqual(result.receipts.days, [{ date: "2026-10-31", usdCents: 10000, payments: 1 }]);
  assert.equal(result.source.verifiedLinks, 1);
  assert.equal(result.source.unresolvedBillingRows, 0);
  const unreviewed = buildFinancialReadModel(policies, endorsements, rows, options);
  assert.deepEqual(unreviewed.receipts.days, [{ date: "2026-11-05", usdCents: 10000, payments: 1 }]);
  assert.equal(unreviewed.source.unresolvedBillingRows, 1);
});

test("confirmação do C exige alvo compatível e nenhum cancelamento concorrente", () => {
  const successor = replacement("000001", "000000");
  const approved = new Map([[
    `${policy.slice(0, -6)}:000001`,
    { predecessorNumber: "000000", cancellationNumber: "000002" },
  ]]);
  const rows = [
    billing("000000", "Total", "2026-10-31T18:30:00Z"),
    billing("000001", "Total", "2026-11-05T18:30:00Z"),
  ];
  for (const cancellations of [
    [cancellation("000003", "000000")],
    [cancellation("000002", "000001")],
    [cancellation("000002", "000000"), cancellation("000003", "000000")],
  ]) {
    const result = buildFinancialReadModel(policies, [successor, ...cancellations], rows, {
      ...options,
      approvedPredecessors: approved,
    });
    assert.equal(result.source.verifiedLinks, 0);
    assert.equal(result.receipts.status, "unavailable");
  }
});

test("o C sem sucessor comprovado preserva baixa histórica isolada e não cria saldo", () => {
  const result = buildFinancialReadModel(policies, [cancellation("000001", "000000")], [
    billing("000000", "Total", "2026-10-30T18:30:00Z"),
  ], options);
  assert.deepEqual(result.receipts.days, [{ date: "2026-10-30", usdCents: 10000, payments: 1 }]);
  assert.equal(result.receipts.paymentIssues, 0);
  assert.equal(result.aging.recoverableUsdCents, 0);
});

test("congela a expectativa integral e projeta fechamento apenas da população comparável", () => {
  const { compareReceiptForecastMonths, prepareInitialReceiptForecast } = forecastStore;
  assert.equal(typeof prepareInitialReceiptForecast, "function");
  const newPolicy = "223456789012345678901234000000";
  const suspended = "323456789012345678901234000000";
  const changed = "423456789012345678901234000000";
  const state = (asOf, entries) => ({ ...options, asOf, policyStatuses: new Map(entries) });
  const initialPolicies = [
    ...policies,
    { numero_apolice: suspended, proposta: principal() },
    { numero_apolice: changed, proposta: principal() },
  ];
  const initialBilling = [
    billing("000000", "Total", "2026-11-02T13:00:00Z"),
    billing("000000", "Aberta", null, { id: "suspended", numero_apolice: suspended }),
    billing("000000", "Aberta", null, { id: "changed", numero_apolice: changed }),
  ];
  const initial = prepareInitialReceiptForecast(
    buildFinancialReadModel(
      initialPolicies,
      [],
      initialBilling,
      state("2026-11-03", [
        [policy, "PAGA"],
        [suspended, "ABERTA"],
        [changed, "ABERTA"],
      ]),
    ),
    10,
  );
  assert.equal(initial.usdCents, 30000);
  const current = buildFinancialReadModel(
    [
      ...initialPolicies,
      { numero_apolice: newPolicy, proposta: { ...principal(), data_emissao: "2026-11-05" } },
    ],
    [],
    [
      ...initialBilling,
      billing("000000", "Total", "2026-11-07T13:00:00Z", { id: "new", numero_apolice: newPolicy }),
    ],
    state("2026-11-10", [
      [policy, "PAGA"],
      [suspended, "SUSPENSA"],
      [changed, "ABERTA"],
      [newPolicy, "PAGA"],
    ]),
  );
  const row = compareReceiptForecastMonths(current, [initial], 10).find(
    ({ month }) => month === "2026-11",
  );
  assert.equal(current.receipts.paidPolicies, 2);
  assert.equal(row.initial.usdCents, 30000);
  assert.equal(row.revised.usdCents, 20000);
  assert.equal(row.remaining.usdCents, 10000);
  assert.equal(row.realized.usdCents, 20000);
  assert.equal(row.cohort.realizedUsdCents, 10000);
  assert.equal(row.cohort.newContractUsdCents, 10000);
  assert.equal(row.cohort.lostEligibilityUsdCents, 10000);
  assert.deepEqual(
    row.curve.find(({ date }) => date === "2026-11-10"),
    {
      date: "2026-11-10",
      initialUsdCents: 10000,
      revisedUsdCents: 10000,
      realizedUsdCents: 10000,
    },
  );
  assert.deepEqual(
    row.curve.find(({ date }) => date === "2026-11-20"),
    {
      date: "2026-11-20",
      initialUsdCents: 30000,
      revisedUsdCents: 20000,
      realizedUsdCents: null,
    },
  );
  assert.equal(JSON.stringify(row).includes(suspended), false);
  assert.equal(JSON.stringify(row).includes("billing-000000"), false);
  assert.equal(JSON.stringify(row).includes('"population":'), false);
});

test("liga a renovação projetada à fatura emitida pela cobertura comprovada", () => {
  const invoice = (seq, start, end) => ({
    numero_apolice: policy,
    numero_endosso: seq,
    proposta: {
      endosso_A: {
        data_emissao: `${start}T10:00:00-03:00`,
        proposta_endosso_A: {
          descricao_motivo_endosso: `Fatura mensal de [${start}] até [${end}].`,
          proposta: principal(),
        },
      },
    },
  });
  const previousDocs = [
    invoice("000001", "2026-09-05", "2026-10-05"),
    invoice("000002", "2026-10-05", "2026-11-05"),
  ];
  const previousBills = [
    billing("000001", "Total", "2026-09-06T12:00:00Z", { data_vencimento: "2026-09-06" }),
    billing("000002", "Total", "2026-10-06T12:00:00Z", { data_vencimento: "2026-10-06" }),
  ];
  const initial = forecastStore.prepareInitialReceiptForecast(
    buildFinancialReadModel(policies, previousDocs, previousBills, {
      ...options,
      asOf: "2026-11-01",
    }),
    10,
  );
  assert.equal(initial.estimatedUsdCents, 10000);
  const current = buildFinancialReadModel(
    policies,
    [...previousDocs, invoice("000003", "2026-11-05", "2026-12-05")],
    [
      ...previousBills,
      billing("000003", "Total", "2026-11-06T12:00:00Z", { data_vencimento: "2026-11-06" }),
    ],
    { ...options, asOf: "2026-11-07" },
  );
  const currentMonth = ({ month }) => month === "2026-11";
  const row = forecastStore.compareReceiptForecastMonths(current, [initial], 10).find(currentMonth);
  assert.equal(row.cohort.realizedUsdCents, 10000);
  assert.equal(row.revised.usdCents, 10000);
  assert.equal(row.cohort.closureDeviationUsdCents, 0);
  const changedThreshold = forecastStore
    .compareReceiptForecastMonths(current, [initial], 15)
    .find(currentMonth);
  assert.equal(changedThreshold.revised, null);
  assert.equal(changedThreshold.cohort.realizedUsdCents, 10000);
  assert.equal(changedThreshold.cohort.lostEligibilityUsdCents, null);
});

test("separa recuperação, preserva vencimento corrigido e distingue desaparecimento de perda", () => {
  const other = "223456789012345678901234000000";
  const missing = "323456789012345678901234000000";
  const sourcePolicies = [
    ...policies,
    { numero_apolice: other, proposta: principal() },
    { numero_apolice: missing, proposta: principal() },
  ];
  const policyStatuses = new Map([
    [policy, "ABERTA"],
    [other, "ABERTA"],
    [missing, "ABERTA"],
  ]);
  const recovered = billing("000000", "Aberta", null, {
    id: "recovered",
    numero_apolice: other,
    data_vencimento: "2026-10-30",
  });
  const initialOpen = billing("000000", "Aberta", null);
  const baseline = forecastStore.prepareInitialReceiptForecast(
    buildFinancialReadModel(
      sourcePolicies,
      [],
      [
        initialOpen,
        recovered,
        billing("000000", "Aberta", null, { id: "missing", numero_apolice: missing }),
      ],
      { ...options, asOf: "2026-11-01", policyStatuses },
    ),
    10,
  );
  assert.equal(baseline.usdCents, 30000);
  const successor = replacement("000002", "000000");
  successor.proposta.endosso_A.proposta_endosso_A.proposta = principal(135);
  const current = buildFinancialReadModel(
    sourcePolicies,
    [cancellation("000001", "000000"), successor],
    [
      { ...initialOpen, situacao_emissao: "Cancelada" },
      billing("000002", "Aberta", null, { data_vencimento: "2026-11-24", valor_total: 135 }),
      { ...recovered, status_pagamento: "Total", data_quitacao: "2026-11-06T12:00:00Z" },
    ],
    { ...options, asOf: "2026-11-07", policyStatuses },
  );
  const row = forecastStore
    .compareReceiptForecastMonths(current, [baseline], 10)
    .find(({ month }) => month === "2026-11");
  assert.equal(row.revised.usdCents, 23500);
  assert.equal(row.revised.status, "partial");
  assert.equal(row.cohort.unresolvedCount, 1);
  assert.equal(row.cohort.lostEligibilityUsdCents, 0);
  assert.equal(row.cohort.recoveryUsdCents, 10000);
  assert.equal(row.cohort.initialUndatedUsdCents, 10000);
  assert.equal(row.cohort.closureDeviationUsdCents, null);
  assert.equal(row.curve.find(({ date }) => date === "2026-11-23").revisedUsdCents, 10000);
  assert.equal(row.curve.find(({ date }) => date === "2026-11-24").revisedUsdCents, 23500);
});

test("mantém o fechamento da coorte após a última quitação mesmo com lacuna na agenda geral", () => {
  const initial = forecastStore.prepareInitialReceiptForecast(
    buildFinancialReadModel(policies, [], [billing("000000", "Aberta", null)], {
      ...options,
      asOf: "2026-11-01",
    }),
    10,
  );
  const current = buildFinancialReadModel(
    policies,
    [],
    [billing("000000", "Total", "2026-11-12T12:00:00Z")],
    options,
  );
  assert.equal(current.forecast.months[0].status, "unavailable");
  const row = forecastStore
    .compareReceiptForecastMonths(current, [initial], 10)
    .find(({ month }) => month === "2026-11");
  assert.equal(row.remaining.usdCents, 0);
  assert.equal(row.revised.usdCents, 10000);
  assert.equal(row.cohort.realizedUsdCents, 10000);
});

test("painel reconcilia transferências vindas dos payloads e retorna só agregados", () => {
  const result = buildFinancialReadModel(
    policies,
    [cancellation("000001", "000000"), replacement("000002", "000000")],
    [
      billing("000000", "Total", "2026-10-10T13:00:00+00:00", { situacao_emissao: "Cancelada" }),
      billing("000002", "Total", "2026-11-05T13:00:00+00:00"),
    ],
    options,
  );
  assert.deepEqual(result.receipts.days, [{ date: "2026-10-10", usdCents: 10000, payments: 1 }]);
  assert.equal(result.source.verifiedLinks, 1);
  assert.equal(JSON.stringify(result).includes(policy), false);
  assert.equal(JSON.stringify(result).includes("billing-000000"), false);
});

test("painel deixa fora do caixa valor sem correspondência de moeda e parcela", () => {
  const result = buildFinancialReadModel(
    policies,
    [],
    [billing("000000", "Total", "2026-11-05T13:00:00+00:00", { valor_total: 123 })],
    options,
  );
  assert.equal(result.receipts.status, "unavailable");
  assert.deepEqual(result.receipts.days, []);
  assert.equal(result.source.unresolvedBillingRows, 1);
});

test("sucessora comprovada sem linha antecessora mantém caixa acumulado sem forçar competência", () => {
  const result = buildFinancialReadModel(
    policies,
    [cancellation("000001", "000000"), replacement("000002", "000000")],
    [billing("000002", "Total", "2026-11-05T13:00:00+00:00")],
    options,
  );
  assert.deepEqual(result.receipts.days, []);
  assert.equal(result.receipts.unallocated, 1);
  assert.equal(result.receipts.accumulatedUsdCents, 10000);
});

test("saldo aberto exige correspondência do valor total com a parcela em USD", () => {
  const result = buildFinancialReadModel(
    policies,
    [],
    [billing("000000", "Aberta", null, { valor_total: 550 })],
    options,
  );
  assert.equal(result.aging.recoverableUsdCents, 0);
  assert.equal(result.aging.status, "unavailable");
  assert.equal(result.source.unresolvedBillingRows, 1);
});

test("RN-09 valida cada versão aberta em USD e usa o valor e o vencimento corrigidos", () => {
  const successor = replacement("000002", "000000");
  successor.proposta.endosso_A.proposta_endosso_A.proposta = principal(135);
  const result = buildFinancialReadModel(
    policies,
    [cancellation("000001", "000000"), successor],
    [
      billing("000000", "Aberta", null, { situacao_emissao: "Cancelada" }),
      billing("000002", "Aberta", null, { data_vencimento: "2026-12-11", valor_total: 135 }),
    ],
    options,
  );
  assert.equal(result.source.verifiedLinks, 1);
  assert.equal(result.source.unresolvedBillingRows, 0);
  assert.equal(result.forecast.months.find(({ month }) => month === "2026-11").regularUsdCents, 0);
  assert.equal(
    result.forecast.months.find(({ month }) => month === "2026-12").regularUsdCents,
    13500,
  );
});

test("valor divergente na versão aberta já substituída preserva só a evidência não monetária", () => {
  const endorsements = [cancellation("000001", "000000"), replacement("000002", "000000")];
  const previous = billing("000000", "Aberta", null, {
    situacao_emissao: "Cancelada",
    valor_total: 0,
  });
  const receipt = buildFinancialReadModel(
    policies,
    endorsements,
    [previous, billing("000002", "Total", "2026-11-05T13:00:00Z")],
    options,
  );
  assert.equal(receipt.source.unresolvedBillingRows, 1);
  assert.equal(receipt.source.verifiedLinks, 1);
  assert.equal(receipt.receipts.status, "complete");
  assert.deepEqual(receipt.receipts.days, [{ date: "2026-11-05", usdCents: 10000, payments: 1 }]);
  const unpaid = buildFinancialReadModel(
    policies,
    endorsements,
    [previous, billing("000002", "Aberta", null, { data_vencimento: "2026-12-11" })],
    options,
  );
  assert.equal(unpaid.source.unresolvedBillingRows, 1);
  assert.equal(
    unpaid.forecast.months.find(({ month }) => month === "2026-12").regularUsdCents,
    10000,
  );
});

test("matriz de quitação preserva competência e valor em 26 cadeias com uma parcela por documento", () => {
  const fixturePolicies = [];
  const fixtureEndorsements = [];
  const fixtureBilling = [];
  const statuses = new Map();
  for (let i = 0; i < 26; i++) {
    const number = "12" + String(i + 1).padStart(22, "0") + "000000";
    const successor = replacement("000002", "000000");
    successor.numero_apolice = number;
    successor.proposta.endosso_A.proposta_endosso_A.descricao_motivo_endosso =
      "Emissão substituindo o documento nº " + number;
    const oldPaid = i < 7;
    const newPaid = i < 13;
    fixturePolicies.push({ numero_apolice: number, proposta: principal() });
    fixtureEndorsements.push(
      { ...cancellation("000001", "000000"), numero_apolice: number },
      successor,
    );
    fixtureBilling.push(
      {
        ...billing(
          "000000",
          oldPaid ? "Total" : "Aberta",
          oldPaid ? "2026-10-10T13:00:00Z" : null,
          {
            situacao_emissao: "Cancelada",
          },
        ),
        id: `old-${i}`,
        numero_apolice: number,
      },
      {
        ...billing("000002", newPaid ? "Total" : "Aberta", newPaid ? "2026-11-05T13:00:00Z" : null),
        id: `new-${i}`,
        numero_apolice: number,
      },
    );
    statuses.set(number, "PAGA");
  }
  const result = buildFinancialReadModel(fixturePolicies, fixtureEndorsements, fixtureBilling, {
    ...options,
    policyStatuses: statuses,
  });
  assert.equal(result.source.verifiedLinks, 26);
  assert.equal(result.source.unresolvedBillingRows, 0);
  assert.deepEqual(result.receipts.days, [
    { date: "2026-10-10", payments: 7, usdCents: 70000 },
    { date: "2026-11-05", payments: 6, usdCents: 60000 },
  ]);
});

test("sucessora aberta exige evidência do estado de pagamento da antecessora", () => {
  const result = buildFinancialReadModel(
    policies,
    [cancellation("000001", "000000"), replacement("000002", "000000")],
    [billing("000002", "Aberta", null)],
    options,
  );
  assert.equal(result.aging.status, "unavailable");
  assert.equal(result.forecast.months[0].regularUsdCents, 0);
  assert.equal(result.source.unresolvedBillingRows, 1);
});

test("duas propostas multiparcelas não ligam parcelas distintas de uma amostra incompleta", () => {
  const multi = principal();
  multi.pagamento.parcelas.push({ ...multi.pagamento.parcelas[0], numero_parcela: "2" });
  const successor = replacement("000002", "000000");
  successor.proposta.endosso_A.proposta_endosso_A.proposta = multi;
  const result = buildFinancialReadModel(
    [{ numero_apolice: policy, proposta: multi }],
    [cancellation("000001", "000000"), successor],
    [
      billing("000000", "Total", "2026-10-10T13:00:00Z", { situacao_emissao: "Cancelada" }),
      billing("000002", "Total", "2026-11-05T13:00:00Z", { numero_parcela: "2" }),
    ],
    options,
  );
  assert.equal(result.receipts.status, "unavailable");
  assert.equal(result.source.unresolvedBillingRows, 2);
});

test("cancelamento com alvos incompatíveis registra pendência financeira", () => {
  const conflicting = cancellation("000002", "000000");
  const wrapper = conflicting.proposta.endosso_C.proposta_endosso_C;
  wrapper.tipo_cancelamento = "ENCERRAMENTO";
  wrapper.descricao_motivo_endosso = `Cancela os efeitos do documento nº ${doc("000001")}.`;
  const result = buildFinancialReadModel(
    policies,
    [conflicting],
    [billing("000000", "Aberta", null)],
    options,
  );
  assert.equal(result.aging.status, "unavailable");
  assert.equal(result.source.unresolvedBillingRows, 1);
});

test("estado de estorno exige revisão mesmo com prefixo de quitação total", () => {
  const result = buildFinancialReadModel(
    policies,
    [],
    [billing("000000", "Total estornado", "2026-11-05T13:00:00Z")],
    options,
  );
  assert.equal(result.receipts.status, "unavailable");
  assert.equal(result.receipts.accumulatedUsdCents, 0);
  assert.equal(result.source.unresolvedBillingRows, 1);
});

test("confirmação documental privada conserva as duas cadeias na forma de G31", () => {
  const confirmed = replacement("000005", "000001");
  confirmed.proposta.endosso_A.proposta_endosso_A.descricao_motivo_endosso =
    "Emissão de endosso A.";
  const result = buildFinancialReadModel(
    policies,
    [
      { numero_apolice: policy, numero_endosso: "000000", proposta: principal(),
        data_emissao_original: "2026-11-03T13:00:00Z" },
      {
        numero_apolice: policy,
        numero_endosso: "000001",
        proposta: {
          endosso_A: { data_emissao: "2026-11-02T13:00:00Z", proposta_endosso_A: { proposta: principal() } },
        },
      },
      cancellation("000002", "000000"),
      replacement("000003", "000000"),
      cancellation("000004", "000001"),
      confirmed,
    ],
    [
      billing("000000", "Aberta", null, { situacao_emissao: "Cancelada" }),
      billing("000001", "Aberta", null, { situacao_emissao: "Cancelada" }),
      billing("000003", "Total", "2026-11-05T13:00:00+00:00"),
      billing("000005", "Total", "2026-11-06T13:00:00+00:00"),
    ],
    { ...options, approvedPredecessors: new Map([[`${policy.slice(0, -6)}:000005`, "000001"]]) },
  );
  assert.equal(result.source.verifiedLinks, 2);
  assert.equal(result.receipts.accumulatedUsdCents, 20000);
  const tmp = derivePaymentTime(result.paymentTime);
  assert.equal(tmp.summary.analyzed, 2);
  assert.equal(tmp.summary.meanDays, 3);
  assert.equal(derivePaymentTime(result.paymentTime, { perspective: "recurring" }).summary.meanDays, 4);
});

test("agenda e estimativa do prêmio avançam com evidência contratual mesmo com valor histórico em disputa", () => {
  const invoice = (seq, start, end) => ({
    numero_apolice: policy,
    numero_endosso: seq,
    proposta: {
      endosso_A: {
        data_emissao: `${start}T10:00:00-03:00`,
        proposta_endosso_A: {
          descricao_motivo_endosso: `Fatura mensal referente ao período de [${start}] até [${end}].`,
          proposta: principal(),
        },
      },
    },
  });
  const result = buildFinancialReadModel(
    policies,
    [invoice("000001", "2026-10-24", "2026-11-24"), invoice("000002", "2026-11-24", "2026-12-24")],
    [
      billing("000001", "Total", "2026-10-25T13:00:00+00:00", {
        valor_total: 123,
        data_vencimento: "2026-10-24",
      }),
      billing("000002", "Total", "2026-11-25T13:00:00+00:00", {
        valor_total: 123,
        data_vencimento: "2026-11-24",
      }),
    ],
    options,
  );
  assert.equal(result.receipts.status, "unavailable");
  assert.equal(result.forecast.agenda[0].month, "2026-12");
  assert.equal(result.forecast.months[1].estimatedUsdCents, 10000);
});

test("previsão usa obrigação existente e exclui saldo suspenso sem apagá-lo", () => {
  const other = "223456789012345678901234000000";
  const result = buildFinancialReadModel(
    [...policies, { numero_apolice: other, proposta: principal() }],
    [],
    [
      billing("000000", "Aberta", null, { data_vencimento: "2026-12-10" }),
      billing("000000", "Aberta", null, {
        id: "other",
        numero_apolice: other,
        data_vencimento: "2026-11-01",
      }),
    ],
    {
      ...options,
      policyStatuses: new Map([
        [policy, "ABERTA"],
        [other, "SUSPENSA"],
      ]),
    },
  );
  assert.equal(
    result.forecast.months.find(({ month }) => month === "2026-12").regularUsdCents,
    10000,
  );
  assert.equal(result.aging.nonRecoverableCount, 1);
  assert.equal(result.aging.recoverableUsdCents, 0);
});

test("a próxima renovação anual elegível mantém o valor integral mesmo fora da janela trimestral", () => {
  const invoice = (seq, start, end) => ({
    numero_apolice: policy,
    numero_endosso: seq,
    proposta: {
      endosso_A: {
        data_emissao: `${start}T10:00:00-03:00`,
        proposta_endosso_A: {
          descricao_motivo_endosso: `Fatura anual referente ao período de [${start}] até [${end}].`,
          proposta: principal(),
        },
      },
    },
  });
  const result = buildFinancialReadModel(
    policies,
    [invoice("000001", "2025-08-01", "2026-08-01"), invoice("000002", "2026-08-01", "2027-08-01")],
    [
      billing("000001", "Total", "2025-08-01T13:00:00Z", { data_vencimento: "2025-08-01" }),
      billing("000002", "Total", "2026-08-01T13:00:00Z", { data_vencimento: "2026-08-01" }),
    ],
    options,
  );
  assert.equal(
    result.forecast.months.find(({ month }) => month === "2027-08")?.estimatedUsdCents,
    10000,
  );
  assert.equal(
    result.forecast.months.find(({ month }) => month === "2026-12").estimatedUsdCents,
    0,
  );
});
