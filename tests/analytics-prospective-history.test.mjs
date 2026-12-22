import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProspectiveCapture,
  summarizeProspectiveTransitions,
} from "../src/lib/analytics/prospective-history.server.ts";

const claim = { observedAt: "2026-12-01T02:59:59Z", policies: [], endorsements: [], billing: [] };
const secret = "synthetic-key-for-database-tests-only";
const cpf = "529.982.247-25";
const proposal = { partes: [{ papel_parte: "SEGURADO", documentos_identificacao: [
  { tipo_identificacao: "CPF", valor_identificacao: cpf },
] }], datas: { assinatura: "2025-09-02", data_emissao: "2025-09-03" } };

test("captura da carteira usa o dia de Fortaleza e conserva observação sem data administrativa", () => {
  const policies = ["101", "102"].map((number) => ({
    id: `371ae232-6b4f-4cde-8faf-aa913be17${number}`, numero_apolice: number, proposta: proposal,
  }));
  const endorsements = policies.map((policy) => ({ ...policy, numero_endosso: "000000" }));
  const input = { ...claim, policies, endorsements };
  const result = buildProspectiveCapture(input, secret, 10);
  assert.equal(result.position.as_of, "2026-11-30");
  assert.equal(result.position.active_policies, 2);
  assert.equal(result.events[0].subject, result.events[1].subject);
  assert.match(result.events[0].subject, /^v1:[a-f0-9]{64}$/);
  assert.ok(result.events.every((event) => event.effective_on === null));
  assert.ok(!JSON.stringify(result.events).includes(cpf));
  assert.equal(buildProspectiveCapture({ ...input, observedAt: "2026-12-01T03:00:00Z" }, secret, 10).position.as_of, "2026-12-01");
  assert.notEqual(buildProspectiveCapture(input, `${secret}-other`, 10).events[0].subject, result.events[0].subject);
});

test("o último dia congela apenas a população contratual comprovada do mês seguinte", () => {
  const numero_apolice = "123456789012345678901234000000";
  const policy = { id: "371ae232-6b4f-4cde-8faf-aa913be17103", numero_apolice, proposta: {
    ...proposal, datas: { inicio_vigencia: "2026-12-05", fim_vigencia: "2027-12-04" },
    pagamento: { parcelas: [{ numero_parcela: "1", data_vencimento: "2026-12-05",
      composicao_premio_parcela: [{ moeda_premio: "USD", valor_premio: 100 }],
    }] },
  } };
  const billing = [{
    id: "371ae232-6b4f-4cde-8faf-aa913be17104", numero_apolice, numero_endosso: "000000",
    numero_parcela: "1", id_parcela_seguradora: null, numero_proposta: null,
    status_pagamento: "Aberta", situacao_emissao: "Ativa", data_quitacao: null,
    data_vencimento: "2026-12-05", valor_total: 100,
  }];
  const endorsements = [{ ...policy, numero_endosso: "000000" }];
  for (const [index, start, end] of [[1, "2025-08-01", "2026-08-01"], [2, "2026-08-01", "2027-08-01"]]) {
    const numero_endosso = String(index).padStart(6, "0");
    endorsements.push({ ...policy, id: `371ae232-6b4f-4cde-8faf-aa913be1711${index}`, numero_endosso,
      proposta: { endosso_A: { data_emissao: `${start}T10:00:00-03:00`, proposta_endosso_A: {
        descricao_motivo_endosso: `Fatura anual referente ao período de [${start}] até [${end}].`,
        proposta: policy.proposta,
      } } },
    });
    billing.push({ ...billing[0], id: `371ae232-6b4f-4cde-8faf-aa913be1712${index}`, numero_endosso,
      status_pagamento: "Total", data_quitacao: `${start}T13:00:00Z`, data_vencimento: start,
    });
  }
  const input = { ...claim, policies: [policy], endorsements, billing };
  const closing = buildProspectiveCapture(input, secret, 10).nextForecast;
  assert.equal(closing?.month, "2026-12-01");
  assert.equal(closing?.as_of, "2026-11-30");
  assert.equal(closing?.population.length, 1);
  assert.equal(closing?.population[0].usdCents, 10_000);
  assert.equal(buildProspectiveCapture({ ...input, observedAt: "2026-11-30T02:59:59Z" }, secret, 10).nextForecast, null);
});

const event = (policy_id, state, effective_on, overrides = {}) => ({
  policy_id, state, effective_on, effective_source: "contract-register",
  subject: "v1:subject-1", observed_at: "2026-12-30T13:00:00Z", first_paid_on: "2026-09-10",
  ...overrides,
});

test("churn requer perda da última apólice e recuperação mantém a coorte de primeiro pagamento", () => {
  const result = summarizeProspectiveTransitions([
    event("a", "ATIVA", "2026-09-05"), event("b", "ATIVA", "2026-09-10"),
    event("a", "CANCELADA", "2026-10-11"), event("b", "SUSPENSA", "2026-11-20"),
    event("c", "ATIVA", "2026-12-03"),
  ]);
  assert.deepEqual(result, {
    covered: 1, unresolved: 0,
    cohorts: [{ acquiredMonth: "2026-09", month: "2026-11", churn: 1, recoveries: 0 },
      { acquiredMonth: "2026-09", month: "2026-12", churn: 0, recoveries: 1 }],
  });
});

test("lacuna ou identidade contraditória impede afirmar churn ou recuperação", () => {
  const at = event("a", "ATIVA", "2026-09-05");
  const end = event("a", "CANCELADA", null, { effective_source: null });
  assert.deepEqual(summarizeProspectiveTransitions([at, end]), { covered: 0, unresolved: 1, cohorts: [] });
  const changed = event("a", "CANCELADA", "2026-10-01", { subject: "v1:other" });
  assert.deepEqual(summarizeProspectiveTransitions([at, changed]), { covered: 0, unresolved: 2, cohorts: [] });
});


test("estimated month end crosses years without becoming a certified forecast", async () => {
  const { estimateMonthEnd } = await import("../src/lib/analytics/month-end.server.ts");
  const { compareReceiptForecastMonths } = await import("../src/lib/analytics/receipt-forecast-store.server.ts");
  const numero_apolice = "100000000000000000000000000000";
  const payments = { parcelas: [{ numero_parcela: "1", composicao_premio_parcela: [
    { moeda_premio: "USD", valor_premio: 42 },
  ] }] };
  const cut = { as_of: "2026-12-31", captured_at: "2027-01-01T03:05:00Z",
    documents: [{ numero_apolice, numero_endosso: "000000", kind: "O", payments }], billing: [] };
  for (const [start, end] of [["2026-11-02", "2026-12-02"], ["2026-12-02", "2027-01-02"]]) {
    const numero_endosso = String(cut.documents.length).padStart(6, "0");
    cut.documents.push({ numero_apolice, numero_endosso, payments, kind: "A",
      issued: start+"T10:00:00-03:00", description: `Fatura mensal [${start}] até [${end}]` });
    cut.billing.push({ numero_apolice, numero_endosso, numero_parcela: "1", id: numero_endosso,
      status_pagamento: "Total", situacao_emissao: "Ativa", data_vencimento: start,
      data_quitacao: start+"T13:00:00Z", valor_total: 42 });
  }
  const result = estimateMonthEnd(cut, new Map());
  assert.equal(result.month, "2027-01");
  assert.equal(result.estimatedUsdCents, 4200);
  assert.equal(result.usdCents, 4200);
  assert.equal(result.status, "partial");
  const evidence = { asOf: "2027-01-03", forecast: { months: [] }, receipts: { days: [], status: "complete" } };
  const compare = (...values) => compareReceiptForecastMonths(evidence, values, 10, { requirePriorClose: true });
  assert.equal(compare(result)[0].initial.captureBasis, "estimated_close");
  assert.doesNotMatch(JSON.stringify(compare(result)), /renewal:/);
  const certified = { ...result, status: "complete", estimatedUsdCents: 0, captureBasis: "prior_close" };
  assert.equal(compare(certified, result)[0].initial.captureBasis, "prior_close");
  assert.equal(compare(result, certified)[0].initial.captureBasis, "prior_close");
  assert.equal(estimateMonthEnd({ ...cut, as_of: "2026-12-30" }, new Map()), null);
});
