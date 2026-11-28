import assert from "node:assert/strict";
import test from "node:test";

const valid = "529.982.247-25";
const another = "111.444.777-35";
const party = (id) => ({ papel_parte: "SEGURADO", documentos_identificacao: [{ tipo_identificacao: "CPF", valor_identificacao: id }] });
const proposal = (...ids) => ({ partes: ids.map(party) });
const payment = (policyId, date, usdCents) => ({ policyId, payment: { date, usdCents } });

test("insured identity only accepts one unambiguous CPF and ignores external IDs", async () => {
  const { readInsuredCpf } = await import("../src/lib/analytics/insured-identity.server.ts");
  assert.equal(readInsuredCpf(proposal(valid, "52998224725")), "52998224725");
  assert.equal(readInsuredCpf(proposal(valid, another)), null);
  assert.equal(readInsuredCpf(proposal(valid, "11111111111")), null);
  assert.equal(readInsuredCpf({ partes: [{ papel_parte: "SEGURADO", id_pessoa_origem: valid }] }), null);
});

test("prêmio pago acumula várias apólices por segurado e aquisição usa a primeira quitação", async () => {
  const { summarizeInsuredPayments } = await import("../src/lib/analytics/insured-metrics.server.ts");
  const result = summarizeInsuredPayments({
    obligations: [
      payment("a", "2026-09-10", 3000), payment("b", "2026-06-02", 1500),
      payment("c", "2026-07-01", 1000), payment("c", null, 2500),
      payment("unknown", "2026-05-01", 500),
    ],
    issues: [],
  }, new Map([["a", valid], ["b", valid], ["c", another]]), "2026-11-28");
  assert.equal(result.ltv.totalUsdCents, 8000);
  assert.equal(result.ltv.insuredCount, 2);
  assert.equal(result.ltv.unattributedPaymentCount, 1);
  assert.deepEqual(result.acquisitions.days, [{ date: "2026-06-02", insuredCount: 1 }]);
  assert.equal(result.acquisitions.undatedInsuredCount, 1);
  assert.doesNotMatch(JSON.stringify(result), /529|111\.444|unknown/);
});

test("apólices elegíveis são filtradas antes de deduplicar o perfil", async () => {
  const { deriveScopedInsuredProfile } = await import("../src/lib/analytics/portfolio-profile.ts");
  const policy = (num, state, cpf, birthDate = "1990-01-01") => ({
    numeroApolice: num, state, birthDate, coverageStartMonth: "2026-04",
    coverages: [{ code: "1", name: "Básica" }],
    proposta: { ...proposal(cpf), itens: [{ dados_item: { ocupacao: "Dentista" } }] },
  });
  const policies = [policy("1", "ATIVA", valid), policy("2", "CANCELADA", valid, "1980-01-01"), policy("3", "ATIVA", "00000000000")];
  const selection = { coverage: "code:1", from: null, to: null };
  const active = deriveScopedInsuredProfile(policies, "2026-11-28", { ...selection, states: ["ATIVA"] });
  assert.equal(active.insuredCount, 1);
  assert.equal(active.policiesWithoutIdentity, 1);
  assert.deepEqual(active.age.ages, { 36: 1 });
  const mixed = deriveScopedInsuredProfile(policies, "2026-11-28", { ...selection, states: ["ATIVA", "CANCELADA"] });
  assert.equal(mixed.insuredCount, 1);
  assert.deepEqual(mixed.age.ages, {});
  assert.equal(mixed.profession.total, 1);
  assert.equal(deriveScopedInsuredProfile(policies, "2026-11-28", { ...selection, states: [] }).insuredCount, 0);
});

test("catálogo ativo mantém 19 módulos e a configuração anterior de saúde disponível", async () => {
  const { ANALYTICS_CHART_IDS, ANALYTICS_MODULES } = await import("../src/lib/analytics/module-config.ts");
  const titlesByArea = Object.fromEntries(["financial", "portfolio", "operational"].map(area => [
    area, ANALYTICS_CHART_IDS.filter(id => ANALYTICS_MODULES[id].tab === area).length,
  ]));
  assert.deepEqual(titlesByArea, { financial: 7, portfolio: 8, operational: 4 });
  assert.ok(ANALYTICS_CHART_IDS.includes("repasse"));
  assert.equal(ANALYTICS_MODULES.financialHealth.tab, "financial");
});

test("atribuição histórica exige original corroborado e exclui troca de CPF no documento", async () => {
  const { approvedHistoricalInsured } = await import("../src/lib/analytics/insured-identity.server.ts");
  const ids = new Map([["a","52998224725"],["b","52998224725"],["c","52998224725"],["d","52998224725"]]);
  const docs = [
    { numero_apolice:"a", numero_endosso:"000000", proposta:proposal(valid) },
    { numero_apolice:"b", numero_endosso:"000000", proposta:proposal(valid) },
    { numero_apolice:"b", numero_endosso:"000001", proposta:proposal(another) },
    { numero_apolice:"d", numero_endosso:"000000", proposta:proposal(valid) },
    { numero_apolice:"d", numero_endosso:"000001", proposta:proposal(valid, another) },
  ];
  assert.deepEqual([...approvedHistoricalInsured(ids, docs)], [["a","52998224725"]]);
});

test("exportação de imagem ou PDF aguarda os dados da seleção", async () => {
  const { exportChartsPdf, exportChartImage } = await import("../src/lib/analytics/export-charts.ts");
  const panel = { matches: () => false, querySelector: () => ({}) };
  await assert.rejects(exportChartsPdf([panel]), /Aguardando os dados do recorte/);
  await assert.rejects(exportChartImage(panel, "png"), /Aguardando os dados do recorte/);
});
