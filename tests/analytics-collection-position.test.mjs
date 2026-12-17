import assert from "node:assert/strict";
import test from "node:test";
import { summarizeCollectionPosition } from "../src/lib/analytics/collection-position.ts";

const referenceDate = "2026-11-20";
const bounds = { from: null, to: null };
const row = (id, policyId, dueDate, changes = {}) => ({
  id,
  policyId,
  documentaryIds: [id],
  currentDocumentaryId: id,
  dueDate,
  amountUsdCents: 5000,
  terminated: false,
  payment: null,
  paymentStatus: "open",
  ...changes,
});
const settled = (id, policyId, date) =>
  row(id, policyId, date, {
    payment: { date, evidenceId: id, usdCents: 3000 },
    paymentStatus: "settled",
  });
const result = (obligations, issues = []) => ({
  obligations,
  issues,
  documentaryCount: obligations.length,
});
const options = { referenceDate, thresholdDays: 10, bounds };

test("funil conta obrigações e USD e aloca cada contrato apenas à etapa financeira prioritária", () => {
  const items = [
    settled("01", "policy1", "2026-11-01"),
    row("02", "policy1", "2026-11-18"),
    row("03", "policy1", "2026-11-20"),
    row("04", "policy2", "2026-11-10"),
    row("05", "policy1", "2026-11-01"),
    row("06", "policy3", "2026-11-21"),
    row("07", "policy4", "2026-11-21", { terminated: true }),
  ];
  const { funnel } = summarizeCollectionPosition(result(items), options, []);
  assert.deepEqual(funnel.stages, {
    upcoming: { obligations: 2, contracts: 1, usdCents: 10000 },
    late: { obligations: 1, contracts: 0, usdCents: 5000 },
    delinquent: { obligations: 2, contracts: 2, usdCents: 10000 },
    settled: { obligations: 1, contracts: 0, usdCents: 3000 },
  });
  assert.equal(funnel.status, "complete");
  assert.equal(JSON.stringify(funnel).includes("policy1"), false);
});

test("faixas elegem o maior atraso por contrato e separam montante em aberto de saldo recuperável", () => {
  const items = [
    row("01", "policy1", "2026-11-13"),
    row("02", "policy1", "2026-09-21"),
    row("03", "policy2", "2026-11-01"),
    row("04", "policy3", "2026-10-16"),
  ];
  const aging = [
    { obligationId: "01", canPay: true },
    { obligationId: "02", canPay: false },
    { obligationId: "03", canPay: true },
    { obligationId: "04", canPay: null },
  ];
  const summary = summarizeCollectionPosition(result(items), options, aging);
  assert.deepEqual(
    summary.aging.bands.map(({ contracts }) => contracts),
    [0, 1, 1, 1],
  );
  assert.deepEqual(
    summary.aging.bands.map(({ usdCents }) => usdCents),
    [5000, 5000, 5000, 5000],
  );
  assert.equal(summary.aging.recoverableUsdCents, 10000);
  assert.equal(summary.aging.status, "complete");
  assert.equal(summary.aging.recoverableStatus, "partial");
});

test("aplica recorte de vencimento antes de alocar o contrato e conserva cobertura explícita", () => {
  const items = [
    row("01", "policy1", "2026-11-10"),
    row("02", "policy1", "2026-11-18"),
    row("03", "policy2", "2026-11-18", { paymentStatus: "indeterminate" }),
  ];
  const filtered = summarizeCollectionPosition(
    result(items, [{ documentaryIds: ["03"], reason: "ambiguous-payment" }]),
    { ...options, bounds: { from: "2026-11-18", to: "2026-11-18" } },
    [{ obligationId: "02", canPay: true }],
  );
  assert.equal(filtered.funnel.stages.delinquent.contracts, 0);
  assert.equal(filtered.funnel.stages.late.contracts, 1);
  assert.equal(filtered.funnel.status, "partial");
  assert.equal(filtered.aging.bands[0].usdCents, 5000);
  assert.equal(filtered.aging.status, "partial");
});
