import assert from "node:assert/strict";
import test from "node:test";

test("auditoria fecha a ponte com transferência, competências e identidades distintas", async () => {
  const { auditCandidateLtv } = await import("../scripts/reconcile-analytics-ltv.mjs");
  const parcel = [["1", [["USD", "100.00"]]]];
  const bill = (policy, document, date) => [
    policy, document, "1", "Total", "Ativa", date, "2026-10-11", "100.00",
  ];
  const result = auditCandidateLtv({
    as_of: "2026-11-28",
    policies: [[1, [[1]], parcel], [2, [[2]], parcel], [3, [], parcel], [4, [[4]], parcel]],
    endorsements: [
      [1, "000000", "", [[1]], parcel],
      [1, "000001", "C", [], [], "CANCELA OS EFEITOS DO DOCUMENTO 000000", "000000", "SUBSTITUICAO"],
      [1, "000002", "A", [[1]], parcel, "SUBSTITUINDO O DOCUMENTO 000000"],
      [2, "000000", "", [[2]], parcel],
      [3, "000000", "", [], parcel],
      [4, "000000", "", [[3]], parcel],
    ],
    billing: [
      bill(1, "000000", "2026-10-11T12:00:00Z"),
      bill(1, "000002", "2026-11-11T12:00:00Z"),
      bill(2, "000000", null),
      bill(3, "000000", "2026-10-11T12:00:00Z"),
      bill(4, "000000", "2026-10-11T12:00:00Z"),
      [4, "000003", "1", "Total", "Ativa", "2026-10-11T12:00:00Z", "2026-10-12", "17.69"],
    ],
    observed: { count: 6, usd_cents: 51769, unknown_amount_count: 0 },
  });
  assert.deepEqual(result.bridge, {
    duplicate: { count: 1, usdCents: 10000 },
    indeterminate: { count: 1, usdCents: 1769 },
    identityConflict: { count: 1, usdCents: 10000 },
    identityMissing: { count: 1, usdCents: 10000 },
    undatedLtv: { count: 1, usdCents: 10000 },
    datedLtv: { count: 1, usdCents: 10000 },
  });
  assert.deepEqual(result.provenTransfers, { count: 1, usdCents: 10000 });
  assert.equal(result.eligibleCash.count, 4);
  assert.equal(result.candidate.totalUsdCents, 20000);
  assert.deepEqual(result.candidate.monthly.map(({ month, usdCents }) => [month, usdCents]), [["2026-10", 10000]]);
  assert.equal(result.indeterminateRecords[0].row, 6);
  assert.doesNotMatch(JSON.stringify(result), /0000000000000|01000000/);
});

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

test("coortes contam segurados com pagamento observado uma vez por competência, respeitando a data de aquisição", async () => {
  const { summarizeInsuredPayments } = await import("../src/lib/analytics/insured-metrics.server.ts");
  const { buildCohortMatrix } = await import("../src/lib/analytics/cohort-matrix.ts");
  const { acquisitions } = summarizeInsuredPayments({
    obligations: [
      payment("alpha", "2026-01-01", 500), payment("alpha", "2026-02-01", 800),
      payment("alpha-again", "2026-02-02", 900), payment("beta", "2026-01-15", 500),
      payment("beta", "2026-03-01", 500), payment("gamma", "2026-01-15", 500),
      payment("gamma", null, 500),
    ], issues: [],
  }, new Map([["alpha", "p1"], ["alpha-again", "p1"], ["beta", "p2"], ["gamma", "p3"]]), "2026-03-15");
  const options = { days: acquisitions.days, activity: acquisitions.activity, referenceMonth: "2026-03", periods: 4 };
  const [full] = buildCohortMatrix(options);
  assert.equal(full.insuredCount, 2);
  assert.deepEqual(full.cells, [
    { status: "entry", insuredCount: 2, percent: 100 },
    { status: "observed", insuredCount: 1, percent: 50 },
    { status: "observed", insuredCount: 1, percent: 50 },
    { status: "future" },
  ]);
  const [filtered] = buildCohortMatrix({ ...options, from: "2026-01-10" });
  assert.deepEqual(filtered.cells, [
    { status: "entry", insuredCount: 1, percent: 100 },
    { status: "observed", insuredCount: 0, percent: 0 },
    { status: "observed", insuredCount: 1, percent: 100 },
    { status: "future" },
  ]);
  assert.doesNotMatch(JSON.stringify(acquisitions), /alpha|beta|gamma|"p[123]"/);
});

test("catálogo ativo mantém 20 módulos e a configuração anterior de saúde disponível", async () => {
  const { ANALYTICS_CHART_IDS, ANALYTICS_MODULES } = await import("../src/lib/analytics/module-config.ts");
  const titlesByArea = Object.fromEntries(["financial", "portfolio", "operational"].map(area => [
    area, ANALYTICS_CHART_IDS.filter(id => ANALYTICS_MODULES[id].tab === area).length,
  ]));
  assert.deepEqual(titlesByArea, { financial: 8, portfolio: 8, operational: 4 });
  assert.deepEqual(ANALYTICS_MODULES.paymentTime, { tab: "financial", contract: null, period: "settlement", width: "half" });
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
