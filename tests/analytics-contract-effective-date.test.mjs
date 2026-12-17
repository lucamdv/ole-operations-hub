import assert from "node:assert/strict";
import test from "node:test";
import { contractEffectiveDate } from "../src/lib/analytics/contract-effective-date.ts";
import { resolveHistoryAccess } from "../src/lib/analytics/prospective-history-scope.ts";
import { compareReceiptForecastMonths } from "../src/lib/analytics/receipt-forecast-store.server.ts";

const number = "123456789012345678901234000000";
const original = {
  id: "original", numero_apolice: number, numero_endosso: "000000",
  proposta: { datas: { inicio_vigencia: "2026-01-01", fim_vigencia: "2026-12-31" } },
};
const asOf = "2026-11-30";
const endorsement = (type, payload) => ({
  id: "evidence", numero_apolice: number, numero_endosso: "000003",
  proposta: { [`endosso_${type}`]: { data_emissao: "2026-11-20T12:00:00Z", [`proposta_endosso_${type}`]: payload } },
});

test("usa a vigência original confirmada para abertura da cobertura", () => {
  assert.deepEqual(contractEffectiveDate([original], "ATIVA", asOf), {
    documentId: "original", effectiveOn: "2026-01-01", source: "ole.coverage-start",
  });
  assert.equal(contractEffectiveDate([original], "ATIVA", "2025-12-31"), null);
});

test("resilição estruturada e vigência reduzida comprovam o encerramento efetivo", () => {
  const a = endorsement("A", { motivo_endosso: "RESILICAO", proposta: { datas: {
    inicio_vigencia: "2026-01-01", fim_vigencia: "2026-11-10" },
  } });
  assert.deepEqual(contractEffectiveDate([original, a], "CANCELADA", asOf), {
    documentId: "evidence", effectiveOn: "2026-11-10", source: "ole.coverage-end",
  });
  const ambiguous = endorsement("A", { motivo_endosso: "CORRECAO", descricao_motivo_endosso: "Desistência", proposta: a.proposta.endosso_A.proposta_endosso_A.proposta });
  assert.equal(contractEffectiveDate([original, ambiguous], "CANCELADA", asOf), null);
  assert.equal(contractEffectiveDate([a], "CANCELADA", asOf), null);
});

test("suspensão exige data específica, alvo documental e motivo estruturado", () => {
  const c = (fields) => endorsement("C", { motivo_endosso: "INADIMPLENCIA", numero_endosso_cancelado: "000000", ...fields });
  assert.equal(contractEffectiveDate([original,c({ datas: { assinatura: "2026-11-12" } })], "SUSPENSA", asOf), null);
  assert.deepEqual(contractEffectiveDate([original,c({ data_suspensao: "2026-11-12T01:30:00.123456Z" })], "SUSPENSA", asOf), {
    documentId: "evidence", effectiveOn: "2026-11-11", source: "ole.contract-suspension",
  });
  assert.equal(contractEffectiveDate([original,c({ data_suspensao: "2026-11-12", tipo_cancelamento: "SUBSTITUICAO" })], "SUSPENSA", asOf), null);
});

test("acesso produtivo exige publicação e controles explícitos, com leitura independente da captura", () => {
  const production = { schema: "public", scope: "production", environment: "production" };
  const preview = { schema: "homolog", scope: "homolog", environment: "preview" };
  assert.equal(resolveHistoryAccess(production, { VERCEL_ENV: "production", ANALYTICS_HISTORY_ENABLED: "1" }), null);
  assert.equal(resolveHistoryAccess(production, { VERCEL_ENV: "preview", ANALYTICS_HISTORY_PRODUCTION_ENABLED: "1" }), null);
  assert.deepEqual(resolveHistoryAccess(production, { VERCEL_ENV: "production", ANALYTICS_HISTORY_PRODUCTION_ENABLED: "1" }), { schema: "public", capture: false });
  assert.deepEqual(resolveHistoryAccess(production, { VERCEL_ENV: "production", ANALYTICS_HISTORY_PRODUCTION_ENABLED: "1", ANALYTICS_HISTORY_ENABLED: "1" }), { schema: "public", capture: true });
  assert.deepEqual(resolveHistoryAccess(preview, {}), { schema: "homolog", capture: false });
  assert.equal(resolveHistoryAccess(preview, { VERCEL_ENV: "production", ANALYTICS_HISTORY_ENABLED: "1" }), null);
});

test("expectativa inicial produtiva admite apenas o fechamento anterior certificado", () => {
  const evidence = {
    asOf: "2026-12-10", forecast: { months: [{ month: "2026-12", status: "complete",
      regularUsdCents: 100, atRiskUsdCents: 0, estimatedUsdCents: 0 }] },
    receipts: { days: [], status: "complete" },
  };
  const capture = { month: "2026-12", asOf: "2026-12-05", captureBasis: "late",
    usdCents: 100, estimatedUsdCents: 0, status: "complete", thresholdDays: 10,
    population: [{ key: "billing:synthetic:000000:1", date: "2026-12-25", dueDate: "2026-12-25", usdCents: 100 }],
  };
  const [missing] = compareReceiptForecastMonths(evidence, [capture], 10, { requirePriorClose: true });
  assert.equal(missing.initial, null);
  assert.equal(missing.closingGap, true);
  assert.equal(missing.referenceCapture.asOf, "2026-12-05");
  const certified = { ...capture, asOf: "2026-11-30", captureBasis: "prior_close" };
  const [closed] = compareReceiptForecastMonths(evidence, [certified, capture], 10, { requirePriorClose: true });
  assert.equal(closed.initial.asOf, "2026-11-30");
  assert.equal(closed.closingGap, undefined);
  const [invalid] = compareReceiptForecastMonths(evidence, [{ ...certified, asOf: "2026-11-29" }], 10, { requirePriorClose: true });
  assert.equal(invalid.initial, null);
  assert.equal(invalid.closingGap, true);
});
