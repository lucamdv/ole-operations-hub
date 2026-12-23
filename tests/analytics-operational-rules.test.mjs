import assert from "node:assert/strict";
import test from "node:test";
import {
  reconcileObligations,
  receiptsInMonth,
} from "../src/lib/analytics/financial-reconciliation.ts";
import {
  captureReceiptForecast,
  compareReceiptForecasts,
} from "../src/lib/analytics/receipt-forecast.ts";
import { deriveCustomerLifecycle } from "../src/lib/analytics/customer-lifecycle.ts";
import {
  deriveReconciledCollection,
  deriveRealizedLtv,
} from "../src/lib/analytics/reconciled-financial-metrics.ts";
import {
  deriveDocumentaryCollection,
  summarizeDocumentaryCollection,
} from "../src/lib/analytics/documentary-collection.ts";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";

const normalizedSource = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function sourceFiles(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap((name) => sourceFiles(`${path}/${name}`));
}

function sourceDigest(paths, normalize = normalizedSource) {
  const files = paths.flatMap(sourceFiles).sort();
  return sha256(JSON.stringify(files.map((file) => [file, normalize(file)])));
}

const open = (id, overrides = {}) => ({
  id,
  policyId: "policy",
  documentId: id,
  installmentNumber: "1",
  dueDate: "2026-10-20",
  amountUsdCents: 10000,
  disposition: "current",
  payment: null,
  ...overrides,
});
const paid = (id, overrides = {}) =>
  open(id, {
    payment: { date: "2026-10-10", usdCents: 10000 },
    ...overrides,
  });
const transfer = (first, last, paymentTransfer = true) =>
  reconcileObligations(
    [paid("original", { disposition: "replaced", ...first }), paid("correction", last)],
    [{ from: "original", to: "correction", paymentTransfer }],
  );
const correction = (changes) =>
  reconcileObligations(
    [open("original", { disposition: "replaced" }), open("correction", changes)],
    [{ from: "original", to: "correction" }],
  );

test("01 faturamentos com parcela 1 e vencimentos diferentes são obrigações distintas", () => {
  const r = reconcileObligations([open("a"), open("b", { dueDate: "2026-11-20" })], []);
  assert.equal(r.obligations.length, 2);
});
test("02 cancelamento para correção mantém o histórico documental", () => {
  assert.deepEqual(transfer().obligations[0].documentaryIds, ["original", "correction"]);
});
test("03 transferência de quitação produz um recebimento", () => {
  const r = transfer();
  assert.equal(receiptsInMonth(r, "2026-10").receipts.length, 1);
});
test("04 transferência mantém o valor pago original", () => {
  assert.equal(transfer().obligations[0].payment.usdCents, 10000);
});
test("05 transferência mantém a data de quitação", () => {
  assert.equal(transfer().obligations[0].payment.date, "2026-10-10");
});
test("06 correção com vencimento em novembro não muda o recebimento de outubro", () => {
  const r = transfer({}, { dueDate: "2026-11-20" });
  assert.equal(receiptsInMonth(r, "2026-10").verifiedUsdCents, 10000);
  assert.equal(receiptsInMonth(r, "2026-11").verifiedUsdCents, 0);
});
test("07 correção aberta substitui o valor pendente", () => {
  assert.equal(correction({ amountUsdCents: 15000 }).obligations[0].amountUsdCents, 15000);
});
test("08 correção aberta substitui o vencimento", () => {
  assert.equal(correction({ dueDate: "2026-11-20" }).obligations[0].dueDate, "2026-11-20");
});
test("09 correção aberta pode mudar número, valor e vencimento", () => {
  const [row] = correction({
    installmentNumber: "2",
    amountUsdCents: 15000,
    dueDate: "2026-11-20",
  }).obligations;
  assert.deepEqual([row.amountUsdCents, row.dueDate], [15000, "2026-11-20"]);
});
test("10 cadeia múltipla conserva todas as versões e o registro final", () => {
  const r = reconcileObligations(
    [open("c"), open("a", { disposition: "replaced" }), open("b", { disposition: "replaced" })],
    [
      { from: "b", to: "c" },
      { from: "a", to: "b" },
    ],
  );
  assert.deepEqual(r.obligations[0].documentaryIds, ["a", "b", "c"]);
});
test("11 coincidência sem elos RN-03 fica em revisão, sem junção arbitrária", () => {
  const r = reconcileObligations([open("a"), open("b")], []);
  assert.equal(r.obligations.length, 0);
  assert.equal(r.issues.filter((i) => i.reason === "duplicate-current").length, 2);
});
test("RN-03 duas cadeias comprovadas no mesmo recorte documental mantêm duas obrigações", () => {
  const records = [
    open("original", { disposition: "replaced" }),
    open("initial-endorsement", { disposition: "replaced" }),
    paid("first-replacement", {
      payment: { date: "2026-10-10", usdCents: 10000, identity: "receipt-a" },
    }),
    paid("second-replacement", {
      payment: { date: "2026-10-15", usdCents: 10000, identity: "receipt-b" },
    }),
  ];
  const links = [
    { from: "original", to: "first-replacement" },
    { from: "initial-endorsement", to: "second-replacement" },
  ];
  const r = reconcileObligations(records, links);
  assert.deepEqual(
    r.obligations.map((o) => o.documentaryIds),
    [
      ["original", "first-replacement"],
      ["initial-endorsement", "second-replacement"],
    ],
  );
  assert.equal(receiptsInMonth(r, "2026-10").verifiedUsdCents, 20000);

  const withoutPaymentIdentity = records.map((row) => ({
    ...row,
    payment: row.payment && { date: row.payment.date, usdCents: row.payment.usdCents },
  }));
  const distinct = reconcileObligations(withoutPaymentIdentity, links);
  assert.equal(distinct.obligations.length, 2);
  assert.equal(receiptsInMonth(distinct, "2026-10").verifiedUsdCents, 20000);
});

test("RN-08 com transferência comprovada a baixa posterior mantém a competência original", () => {
  const r = reconcileObligations(
    [
      paid("original", { disposition: "replaced" }),
      paid("substitute", { payment: { date: "2026-11-05", usdCents: 10000 } }),
    ],
    [{ from: "original", to: "substitute", paymentTransfer: true }],
  );
  assert.equal(r.obligations[0].currentDocumentaryId, "substitute");
  assert.equal(receiptsInMonth(r, "2026-10").verifiedUsdCents, 10000);
  assert.equal(receiptsInMonth(r, "2026-11").verifiedUsdCents, 0);
});

test("RN-08 transferência sem competência original comprovada não entra no mês da baixa", () => {
  const r = reconcileObligations(
    [open("original", { disposition: "replaced" }), paid("substitute")],
    [{ from: "original", to: "substitute", paymentTransfer: true }],
  );
  assert.equal(r.obligations[0].payment.date, null);
  assert.equal(r.obligations[0].payment.usdCents, 10000);
  const month = receiptsInMonth(r, "2026-10");
  assert.equal(month.verifiedUsdCents, 0);
  assert.equal(month.unallocatedPaymentCount, 1);
  assert.equal(month.status, "unavailable");
});

test("RN-08 a mesma identidade de pagamento não pode ser somada em duas cadeias", () => {
  const r = reconcileObligations(
    [
      paid("a", { payment: { date: "2026-10-10", usdCents: 10000, identity: "same-payment" } }),
      paid("b", {
        dueDate: "2026-11-20",
        payment: { date: "2026-10-10", usdCents: 10000, identity: "same-payment" },
      }),
    ],
    [],
  );
  assert.equal(r.obligations.length, 2);
  assert.equal(receiptsInMonth(r, "2026-10").status, "unavailable");
});

test("identidade em disputa ainda protege outra cadeia de contabilizar a mesma quitação", () => {
  const r = reconcileObligations(
    [
      paid("reversal", {
        hasReversal: true,
        payment: { date: "2026-10-10", usdCents: 10000, identity: "same-payment" },
      }),
      paid("other", {
        policyId: "other-policy",
        payment: { date: "2026-10-10", usdCents: 50000, identity: "same-payment" },
      }),
    ],
    [],
  );
  assert.equal(receiptsInMonth(r, "2026-10").verifiedUsdCents, 0);
  assert.equal(r.issues.length, 2);
});

test("a previsão e a inadimplência usam o vencimento e o saldo da sucessora certa", () => {
  const result = reconcileObligations(
    [
      open("first", { disposition: "replaced", dueDate: "2026-10-03" }),
      open("current", { amountUsdCents: 12500, dueDate: "2026-11-09" }),
      open("suspended", { policyId: "suspended", dueDate: "2026-11-01" }),
    ],
    [{ from: "first", to: "current" }],
  );
  const scoped = deriveReconciledCollection(result, {
    referenceDate: "2026-11-12",
    month: "2026-11",
    thresholdDays: 10,
    policies: new Map([
      ["policy", { status: "ATRASADA", canPay: true, canRenew: true }],
      ["suspended", { status: "SUSPENSA", canPay: false, canRenew: false }],
    ]),
  });
  assert.equal(scoped.forecast.atRiskUsdCents, 12500);
  assert.equal(Object.isFrozen(scoped.forecast), true);
  assert.equal(scoped.forecast.recoverableUsdCents, 12500);
  assert.equal(scoped.aging.overdue.find((row) => row.obligationId === "first").daysOverdue, 3);
  assert.equal(scoped.aging.nonRecoverableCount, 1);
});

test("pagamento em revisão não vira saldo aberto e limita a cobertura da previsão", () => {
  const disputed = transfer({}, { payment: null }, false);
  const scoped = deriveReconciledCollection(disputed, {
    referenceDate: "2026-11-12",
    month: "2026-11",
    thresholdDays: 10,
    policies: new Map([["policy", { status: "PAGA", canPay: true, canRenew: true }]]),
  });
  assert.equal(scoped.forecast.recoverableUsdCents, 0);
  assert.equal(scoped.forecast.status, "unavailable");
  assert.equal(scoped.coverageStatus, "unavailable");
  assert.deepEqual(scoped.aging.overdue, []);
});

test("uma disputa apenas no caixa não bloqueia previsão e saldo de obrigações abertas", () => {
  const result = reconcileObligations(
    [
      paid("before", { disposition: "replaced", dueDate: "2026-10-21" }),
      paid("after", { dueDate: "2026-10-21", payment: { date: "2026-11-08", usdCents: 10500 } }),
      open("future", { dueDate: "2026-11-25" }),
    ],
    [{ from: "before", to: "after" }],
  );
  const scoped = deriveReconciledCollection(result, {
    referenceDate: "2026-11-12",
    month: "2026-11",
    thresholdDays: 10,
    policies: new Map([["policy", { status: "ABERTA", canPay: true, canRenew: true }]]),
  });
  assert.equal(receiptsInMonth(result, "2026-10").status, "unavailable");
  assert.equal(scoped.forecast.regularUsdCents, 10000);
  assert.equal(scoped.forecast.status, "complete");
});

test("agenda de renovação não prevalece sobre suspensão comprovada no fechamento", () => {
  const scoped = deriveReconciledCollection(reconcileObligations([], []), {
    referenceDate: "2026-11-12",
    month: "2026-11",
    thresholdDays: 10,
    policies: new Map([["policy", { status: "SUSPENSA", canPay: false, canRenew: false }]]),
    renewals: [candidate({ cadence: "annual" })],
  });
  assert.equal(scoped.forecast.regularUsdCents, 0);
  assert.equal(scoped.forecast.items[0].classification, "excluded");
});

test("divergência entre o vencimento corrigido e o status impede projeção de pagamento", () => {
  const result = reconcileObligations([open("overdue", { dueDate: "2026-11-01" })], []);
  const scoped = deriveReconciledCollection(result, {
    referenceDate: "2026-11-15",
    month: "2026-11",
    thresholdDays: 10,
    policies: new Map([["policy", { status: "ATRASADA", canPay: true, canRenew: true }]]),
    renewals: [candidate()],
  });
  assert.equal(scoped.aging.overdue[0].classification, "delinquent");
  assert.equal(scoped.aging.overdue[0].canPay, null);
  assert.equal(scoped.aging.recoverableUsdCents, 0);
  assert.equal(scoped.forecast.atRiskUsdCents, 0);
  assert.equal(scoped.forecast.status, "unavailable");
  assert.equal(scoped.coverageStatus, "unavailable");
});

test("LTV realizado usa o valor único do pagamento e mantém o histórico após cancelamento", () => {
  const result = reconcileObligations(
    [
      paid("first", { disposition: "replaced" }),
      paid("substitute", {
        disposition: "terminated",
        payment: { date: "2026-11-05", usdCents: 10000 },
      }),
      paid("unknown-customer", { policyId: "other-policy" }),
    ],
    [{ from: "first", to: "substitute", paymentTransfer: true }],
  );
  const ltv = deriveRealizedLtv(result, new Map([["policy", "customer"]]), "2026-11-30");
  assert.equal(ltv.verifiedUsdCents, 10000);
  assert.deepEqual(ltv.customers, [
    { customerId: "customer", paidUsdCents: 10000, paymentCount: 1 },
  ]);
  assert.equal(ltv.status, "partial");
  assert.equal(ltv.unattributedPaymentCount, 1);
});

test("LTV em data de corte não usa quitação sem competência comprovada nem pagamento futuro", () => {
  const result = reconcileObligations(
    [
      open("first", { disposition: "replaced" }),
      paid("substitute"),
      paid("future", { dueDate: "2026-11-30", payment: { date: "2026-11-25", usdCents: 10000 } }),
    ],
    [{ from: "first", to: "substitute", paymentTransfer: true }],
  );
  const ltv = deriveRealizedLtv(result, new Map([["policy", "customer"]]), "2026-11-13");
  assert.equal(ltv.verifiedUsdCents, 0);
  assert.equal(ltv.status, "unavailable");
  assert.equal(ltv.unallocatedPaymentCount, 1);
  const lifetime = deriveRealizedLtv(result, new Map([["policy", "customer"]]));
  assert.equal(lifetime.verifiedUsdCents, 20000);
  assert.equal(lifetime.unallocatedPaymentCount, 1);
  assert.equal(lifetime.status, "complete");
});
test("12 quitações divergentes em valor bloqueiam o caixa da cadeia", () => {
  const r = transfer({}, { payment: { date: "2026-10-10", usdCents: 10100 } });
  assert.equal(r.issues[0].reason, "payment-conflict");
  assert.equal(receiptsInMonth(r, "2026-10").status, "unavailable");
});
test("13 cancelamento contratual preserva quitação comprovada sem estorno", () => {
  const r = reconcileObligations([paid("a", { disposition: "terminated" })], []);
  assert.equal(receiptsInMonth(r, "2026-10").verifiedUsdCents, 10000);
});

const forecast = (month, candidates) => captureReceiptForecast(month, "2026-10-25", candidates);
const candidate = (overrides = {}) => ({
  id: "exposure",
  policyId: "policy",
  cadence: "monthly",
  amountUsdCents: 12000,
  date: "2026-11-20",
  status: "PAGA",
  canPay: true,
  canRenew: true,
  kind: "renewal",
  ...overrides,
});
test("14 previsão anual reconhece o valor integral na próxima renovação", () => {
  assert.equal(forecast("2026-11", [candidate({ cadence: "annual" })]).regularUsdCents, 12000);
});
test("15 previsão anual não parcela nem replica o valor em meses intermediários", () => {
  assert.equal(forecast("2026-12", [candidate({ cadence: "annual" })]).regularUsdCents, 0);
});
test("duas próximas renovações anuais para a mesma apólice exigem validação de agenda", () => {
  const r = forecast("2026-11", [
    candidate({ cadence: "annual" }),
    candidate({ id: "repeat", cadence: "annual", date: "2026-12-20" }),
  ]);
  assert.equal(r.regularUsdCents, 0);
  assert.equal(r.status, "partial");
});

test("16 atraso elegível de competência anterior é recuperação em risco", () => {
  const r = forecast("2026-11", [
    candidate({ kind: "open", status: "ATRASADA", date: "2026-10-22" }),
  ]);
  assert.equal(r.recoveryUsdCents, 12000);
  assert.equal(r.atRiskUsdCents, 12000);
});
test("17 renovação elegível em atraso entra em risco", () => {
  assert.equal(forecast("2026-11", [candidate({ status: "ATRASADA" })]).atRiskUsdCents, 12000);
});
test("18 pré-suspensão bloqueia pagamento e renovação apesar das flags de origem", () => {
  const r = forecast("2026-11", [candidate({ status: "INADIMPLENTE" })]);
  assert.equal(r.items[0].classification, "excluded");
  assert.equal(r.regularUsdCents + r.atRiskUsdCents, 0);
});
test("19 parcelas suspensas permanecem evidência histórica e ficam fora do saldo", () => {
  const r = forecast("2026-11", [candidate({ kind: "open", status: "SUSPENSA" })]);
  assert.equal(r.items[0].amountUsdCents, 12000);
  assert.equal(r.recoverableUsdCents, 0);
});
test("20 saldo recuperável soma somente posições abertas com elegibilidade comprovada", () => {
  const r = forecast("2026-11", [
    candidate({ id: "eligible", kind: "open" }),
    candidate({ id: "blocked", kind: "open", canPay: false }),
    candidate({ id: "unknown", kind: "open", canPay: null }),
  ]);
  assert.equal(r.recoverableUsdCents, 12000);
  assert.equal(r.status, "partial");
});

const start = (policyId = "a", date = "2026-01-01") => ({ type: "start", policyId, date });
const end = (policyId = "a", date = "2026-03-01", reason = "suspension") => ({
  type: "end",
  policyId,
  date,
  reason,
});
test("21 apólice suspensa não reativa com o mesmo ID", () => {
  const r = deriveCustomerLifecycle([start(), end(), start("a", "2026-05-01")]);
  assert.equal(r.active, false);
  assert.equal(r.issues.length, 1);
});
test("22 suspensão da última apólice gera churn por inadimplência", () => {
  const r = deriveCustomerLifecycle([start(), end()]);
  assert.deepEqual(r.churn, [{ date: "2026-03-01", cause: "delinquency" }]);
});
test("23 outra apólice ativa conserva o relacionamento", () => {
  assert.deepEqual(deriveCustomerLifecycle([start(), start("b"), end()]).churn, []);
});
test("24 nova contratação após suspensão recupera o relacionamento", () => {
  const r = deriveCustomerLifecycle([start(), end(), start("b", "2026-05-01")]);
  assert.deepEqual(r.recoveries, ["2026-05-01"]);
});
test("25 recuperação mantém a data original de aquisição da coorte", () => {
  const events = [start(), end(), start("b", "2026-05-01")];
  assert.equal(deriveCustomerLifecycle(events).acquiredOn, null);
  assert.equal(
    deriveCustomerLifecycle(events, ["2026-05-03", "2026-01-15"]).acquiredOn,
    "2026-01-15",
  );
});
test("26 recuperação não apaga o churn histórico", () => {
  const r = deriveCustomerLifecycle([start(), end(), start("b", "2026-05-01")]);
  assert.equal(r.churn.length, 1);
  assert.equal(r.active, true);
});
test("27 perda de elegibilidade preserva a expectativa inicial congelada", () => {
  const initial = forecast("2026-11", [candidate()]);
  const updated = captureReceiptForecast("2026-11", "2026-11-04", [
    candidate({ status: "INADIMPLENTE" }),
  ]);
  const r = compareReceiptForecasts(initial, updated);
  assert.equal(r.initial.regularUsdCents, 12000);
  assert.equal(r.updated.regularUsdCents, 0);
  assert.deepEqual(r.lostEligibilityIds, ["exposure"]);
});
test("28 baixa isolada permanece no histórico mesmo sem sucessor documental", () => {
  const r = reconcileObligations(
    [paid("verified", { policyId: "other-policy" }), paid("unlinked", { disposition: "replaced" })],
    [],
  );
  const period = receiptsInMonth(r, "2026-10");
  assert.equal(
    period.verifiedUsdCents,
    period.receipts.reduce((sum, p) => sum + p.usdCents, 0),
  );
  assert.equal(period.status, "complete");
  assert.equal(period.verifiedUsdCents, 20000);
  assert.equal(r.obligations.find(row => row.id === "unlinked").currentDocumentaryId, null);
  assert.equal(r.obligations.find(row => row.id === "unlinked").terminated, true);
});

test("uma possível transferência não soma a baixa sem sucessor nem retira o crédito já elegível", () => {
  const result = reconcileObligations([
    paid("earlier", { disposition: "replaced", payment: { date: "2026-09-03", usdCents: 10000 } }),
    paid("already-counted"),
  ], []);
  assert.deepEqual(result.obligations.filter(row => row.payment).map(row => row.id), ["already-counted"]);
  assert.ok(result.issues.some(issue => issue.reason === "unlinked-replacement" && issue.affectsPayments !== false));
});

test("uma possível transferência permanece em revisão mesmo se o vencimento divergir", () => {
  const result = reconcileObligations([
    paid("earlier", { disposition: "replaced", dueDate: "2026-09-02" }),
    paid("already-counted"),
  ], []);
  assert.deepEqual(result.obligations.filter(row => row.payment).map(row => row.id), ["already-counted"]);
});

test("provas de pagamentos distintos permitem preservar a competência sem inferir sucessor", () => {
  const result = reconcileObligations([
    paid("earlier", { disposition: "replaced", payment: { date: "2026-09-03", usdCents: 10000, identity: "receipt-1" } }),
    paid("later", { payment: { date: "2026-10-03", usdCents: 10000, identity: "receipt-2" } }),
  ], []);
  assert.equal(receiptsInMonth(result, "2026-09").verifiedUsdCents, 10000);
  assert.equal(receiptsInMonth(result, "2026-10").verifiedUsdCents, 10000);
  assert.equal(result.obligations.find(row => row.id === "earlier").currentDocumentaryId, null);
});
test("29 Repasses Excelsior preserva o gráfico, as fontes, as regras e o pipeline", () => {
  const paths = [
    "src/lib/analytics/paid-active.ts",
    "src/lib/analytics/repasse-rules.ts",
    "src/styles.css",
  ];
  // Gráfico com arredondamento padrão preservado e gerador com ROUND da planilha.
  assert.equal(
    sourceDigest(paths),
    "a0295051b7886c036b2e7776ab194485f5df53a60926dbd9b23eca1378079ec6",
  );
  assert.equal(
    sourceDigest(["src/lib/repasse-map", "src/lib/repasse-map.functions.ts"]),
    "0f070e5c09456a23b23ee31ce33d43f21cda518a03e0640e9c130ab9f06b63f2",
  );
  for (const [file, start, end, expected] of [
    [
      "src/components/analytics/dashboard-charts.tsx",
      "export function RepasseChart",
      "export function AnalyticsChartView",
      "25857fff02c234f9efd5cb3853b05a48d78081edb3f6d51c10a7cc63c5d87671",
    ],
    [
      "src/lib/analytics.functions.ts",
      "    const paidActive = derivePaidActivePremiums(",
      "    const referenceDate = currentFortalezaDate();",
      "e2cdfcebce1660a942c4a8b40832bb50357e2ec2d7bdba86a16947b7a8b0c561",
    ],
  ]) {
    assert.equal(sha256(normalizedSource(file).split(start)[1].split(end)[0]), expected, file);
  }
});
test("30 motores preservam a revisão aprovada de emissão e transporte", () => {
  // Billing sections must still match the baseline before the approved issuance patch.
  for (const [file, start, expected] of [
    ["src/lib/excelsior/motor-sync.server.ts", "async function syncBilling(", "b801a3f1b07c98e212978c9e7f893ae891b3d2dfc3752dac5859689b33594cf8"],
    ["src/lib/excelsior/motor-sync.core.ts", "interface BillingState {", "dd64b240c992eee708e332903b200deba98d010a15f4704c22afa93ed13acb4e"],
  ]) assert.equal(sha256(normalizedSource(file).split(start)[1]), expected);
  // The origin may change, but the billing paths, parameters and retry policy remain fixed.
  const billingMethods = normalizedSource("src/lib/excelsior/motor-client.server.ts")
    .split("  async listOpenBilling()")[1].split("  async testConnection()")[0];
  assert.equal(sha256(billingMethods), "de77936a9e23e5950243f0454d8f73fd0b6cd7a64e3cd74885ed11fd8c2ffa9e");
  // Pin the reviewed motor and callback source from 9e0b32d. Contract display
  // classification is covered separately by policy-status.test.mjs.
  assert.equal(
    sourceDigest([
      "src/lib/excelsior",
      "src/lib/billing",
      "src/routes/api/public/billing-sync-callback.ts",
      "src/routes/api/public/policy-sync-callback.ts",
    ], (file) => {
      const source = normalizedSource(file);
      // Only the read-only classification adapter may evolve in the translator.
      if (file !== "src/lib/excelsior/translate.ts") return source;
      const start = source.indexOf("export function policyEndorsementSignal(");
      const end = source.indexOf("/** Atalho: encontra", start);
      assert.ok(start > 0 && end > start);
      return source.slice(0, start) + source.slice(end);
    }),
    "08136538b0110ff766e6b2bc2bb1be0188c55628d3f409bbe0f52987babd076d",
  );
});

test("RN-08 cadeia e quitações compatíveis dispensam identificador de transação", () => {
  for (const date of ["2026-10-10", "2026-11-05"]) {
    const withoutProof = transfer({}, { payment: { date, usdCents: 10000 } }, false);
    assert.equal(withoutProof.issues.length, 0);
    assert.equal(receiptsInMonth(withoutProof, "2026-10").verifiedUsdCents, 10000);
  }
});
test("RN-07 a correção de parcela quitada mantém também o valor documental", () => {
  const r = transfer({}, { amountUsdCents: 15000 });
  assert.equal(r.issues[0].reason, "payment-conflict");
});

test("possível sucessora aberta no mesmo recorte não vira cobrança de uma parcela quitada", () => {
  const r = reconcileObligations(
    [paid("original", { disposition: "replaced" }), open("current")],
    [],
  );
  assert.deepEqual(r.obligations.map(({ id, terminated, currentDocumentaryId }) =>
    [id, terminated, currentDocumentaryId]), [["original", true, null]]);
  assert.equal(receiptsInMonth(r, "2026-10").verifiedUsdCents, 10000);
  assert.ok(r.issues.some((issue) => issue.reason === "ambiguous-payment"));
});

test("duas quitações em documentos independentes no mesmo vencimento pedem prova do dinheiro", () => {
  const r = reconcileObligations(
    [paid("ended", { disposition: "terminated" }), paid("current")],
    [],
  );
  assert.equal(receiptsInMonth(r, "2026-10").status, "unavailable");
  assert.equal(r.issues.length, 2);
});

test("a quitação de versão intermediária conflita com outra cadeia no vencimento anterior", () => {
  const r = reconcileObligations(
    [
      paid("old", { disposition: "replaced" }),
      paid("current", { installmentNumber: "2", dueDate: "2026-11-20" }),
      paid("external", { disposition: "terminated" }),
    ],
    [{ from: "old", to: "current", paymentTransfer: true }],
  );
  assert.equal(receiptsInMonth(r, "2026-10").status, "unavailable");
  assert.equal(r.issues.filter((issue) => issue.reason === "ambiguous-payment").length, 2);
});

test("chave documental duplicada sinaliza as duas linhas mesmo com IDs físicos diferentes", () => {
  const r = reconcileObligations(
    [
      paid("a", { disposition: "terminated", documentId: "same", installmentNumber: "01" }),
      paid("b", { disposition: "terminated", documentId: "same" }),
    ],
    [],
  );
  assert.equal(r.obligations.length, 0);
  assert.equal(r.issues.filter((issue) => issue.reason === "invalid-document").length, 2);
});

test("provas conflitantes no mesmo dia não atribuem uma causa pela ordem de chegada", () => {
  for (const reasons of [
    ["suspension", "cancellation"],
    ["cancellation", "suspension"],
  ]) {
    const result = deriveCustomerLifecycle([
      start(),
      ...reasons.map((reason) => end("a", "2026-03-01", reason)),
    ]);
    assert.equal(result.churn[0].cause, "undetermined");
    assert.equal(result.issues.length, 2);
  }
});

test("pré-suspensão é risco de vínculo ativo e conflitos de risco ficam indeterminados", () => {
  const late = { type: "risk", date: "2026-02-01", policyId: "a", risk: "late" };
  const over = { ...late, risk: "pre-suspension" };
  assert.equal(deriveCustomerLifecycle([start(), over]).risk, "pre-suspension");
  const result = deriveCustomerLifecycle([start(), late, over]);
  assert.equal(result.risk, "indeterminate");
  assert.equal(result.issues.length, 2);
});
test("origem, valor e vencimento coincidentes não inventam um elo", () => {
  const r = reconcileObligations([paid("a", { disposition: "replaced" }), paid("b")], []);
  assert.equal(receiptsInMonth(r, "2026-10").status, "partial");
  assert.deepEqual(r.obligations.flatMap(row => row.payment ? [row.documentaryIds] : []), [["b"]]);
});
test("ramificações, vínculos cíclicos e explícita reversão são pendências", () => {
  const rows = [open("a", { disposition: "replaced" }), open("b"), open("c")];
  const r = reconcileObligations(rows, [
    { from: "a", to: "b" },
    { from: "a", to: "c" },
  ]);
  assert.equal(r.issues[0].reason, "invalid-replacement");
  const cycle = reconcileObligations(rows.slice(0, 2), [
    { from: "a", to: "b" },
    { from: "b", to: "a" },
  ]);
  assert.equal(cycle.issues[0].reason, "invalid-replacement");
  const reversal = reconcileObligations([paid("a", { hasReversal: true })], []);
  assert.equal(reversal.issues[0].reason, "reversal-evidence");
});

test("funil documental preserva registros e identifica parcelas vedadas pela situação atual", () => {
  const base = {
    numero_parcela: "1",
    situacao_emissao: "Ativa",
    status_pagamento: "Aberta",
    data_vencimento: "2026-11-16",
    data_quitacao: null,
  };
  const rows = ["late", "suspended", "pre-suspension", "unknown"].map((numero_apolice) => ({
    ...base,
    numero_apolice,
  }));
  const states = new Map([
    ["late", "ATRASADA"],
    ["suspended", "SUSPENSA"],
    ["pre-suspension", "INADIMPLENTE"],
  ]);
  const position = deriveDocumentaryCollection(rows, "2026-11-25", 10, states);
  const summary = summarizeDocumentaryCollection(position, { from: null, to: null });
  assert.equal(summary.total, 4);
  assert.equal(summary.nonPayableOpen, 2);
  assert.equal(summary.nonPayableOverdue, 2);
  assert.equal(
    summarizeDocumentaryCollection(position, { from: "2026-11-17", to: null }).nonPayableOpen,
    0,
  );
});

