import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  deriveBeneficiaryRelationsByState,
  summarizeBeneficiaryRelations,
} from "../src/lib/analytics/beneficiary-relations.ts";
import { resolveContractStates } from "../src/lib/analytics/contract-scope.ts";
import { ANALYTICS_MODULES } from "../src/lib/analytics/module-config.ts";

const beneficiary = (id, relation) => ({
  id_pessoa_beneficiario: id,
  parentesco_beneficiario: relation,
});

const policy = (state, ...coverages) => ({
  state,
  proposta: {
    itens: coverages.map((beneficiarios) => ({
      coberturas: [{ beneficiarios }],
    })),
  },
});

const counts = (rows) => Object.fromEntries(rows.map(({ relation, count }) => [relation, count]));

test("deduplica beneficiários entre itens e coberturas apenas dentro da mesma apólice", () => {
  const aggregates = deriveBeneficiaryRelationsByState([
    policy(
      "ATIVA",
      [beneficiary("pessoa-sintetica-1", "CÔNJUGE"), beneficiary("pessoa-sintetica-2", "Filho(a)")],
      [
        beneficiary("pessoa-sintetica-1", "Esposa"),
        beneficiary("pessoa-sintetica-2", " FILHA "),
        beneficiary("pessoa-sintetica-3", "Filho"),
      ],
    ),
    policy("ATIVA", [beneficiary("pessoa-sintetica-1", "marido")]),
    policy("SUSPENSA", [beneficiary("pessoa-sintetica-2", "Mãe")]),
  ]);
  const summary = summarizeBeneficiaryRelations(aggregates, resolveContractStates("beneficiaries"));
  assert.equal(summary.identifiedBeneficiaries, 4);
  assert.equal(summary.eligiblePolicies, 2);
  assert.deepEqual(counts(summary.beneficiaries), { spouse: 2, child: 2 });
  assert.deepEqual(counts(summary.policies), { spouse: 2, child: 1 });
  assert.equal(
    summary.policies.reduce((total, row) => total + row.share, 0),
    1.5,
  );
  assert.ok(summary.beneficiaries.every(({ share }) => share === 0.5));
});

test("normaliza parentescos conhecidos do payload direto e do envelope e agrupa relações ausentes", () => {
  const wrapped = policy("CANCELADA", [
    beneficiary("1", "ENteado(a)"),
    beneficiary("2", "  mãe  "),
    beneficiary("3", "GENITOR(A)"),
    beneficiary("4", "Pai"),
    beneficiary("5", "união_estável"),
    beneficiary("6", "companheiro(a)"),
    beneficiary("7", "Irmã"),
    beneficiary("8", "Irmao(a)"),
    beneficiary("9", null),
    beneficiary("10", "Outro texto livre"),
    beneficiary("11", "  "),
  ]);
  const summary = summarizeBeneficiaryRelations(
    deriveBeneficiaryRelationsByState([
      {
        state: wrapped.state,
        proposta: {
          endosso_A: {
            proposta_endosso_A: { proposta: wrapped.proposta },
          },
        },
      },
    ]),
    ["CANCELADA"],
  );
  assert.deepEqual(counts(summary.beneficiaries), {
    child: 1,
    parent: 3,
    partner: 2,
    sibling: 2,
    unknown: 3,
  });
  assert.deepEqual(counts(summary.policies), {
    child: 1,
    parent: 1,
    partner: 1,
    sibling: 1,
    unknown: 1,
  });
});

test("conta a cobertura e usa toda apólice elegível no denominador mesmo com cadastro incompleto", () => {
  const summariesByState = deriveBeneficiaryRelationsByState([
    policy("ATIVA", [
      beneficiary(null, "Pai"),
      beneficiary(null, "Pai"),
      { id_beneficiario: "registro-local-sintetico", parentesco_beneficiario: "Filha" },
      beneficiary(123, "FILHO"),
      beneficiary("123", "Filha"),
      beneficiary("  ", null),
      null,
    ]),
    policy("ATIVA", []),
    { state: "ATIVA", proposta: null },
    policy("SUSPENSA", [beneficiary("registro-suspenso", "Mãe")]),
    policy("CANCELADA", [beneficiary("registro-cancelado", "Esposo")]),
  ]);
  const summary = summarizeBeneficiaryRelations(summariesByState, ["ATIVA"]);
  assert.equal(summary.eligiblePolicies, 3);
  assert.equal(summary.policiesWithBeneficiaries, 1);
  assert.equal(summary.identifiedBeneficiaries, 1);
  assert.equal(summary.entriesWithoutIdentity, 4);
  assert.deepEqual(counts(summary.beneficiaries), { child: 1 });
  assert.deepEqual(counts(summary.policies), { child: 1, parent: 1, unknown: 1 });
  assert.ok(summary.policies.every(({ share }) => share === 1 / 3));

  const mixed = summarizeBeneficiaryRelations(summariesByState, ["ATIVA", "SUSPENSA", "CANCELADA"]);
  assert.equal(mixed.eligiblePolicies, 5);
  assert.equal(mixed.policiesWithBeneficiaries, 3);
  assert.equal(mixed.identifiedBeneficiaries, 3);
  assert.deepEqual(counts(mixed.beneficiaries), { child: 1, parent: 1, spouse: 1 });
  assert.deepEqual(counts(mixed.policies), { child: 1, parent: 2, spouse: 1, unknown: 1 });

  const empty = summarizeBeneficiaryRelations(summariesByState, []);
  assert.equal(empty.eligiblePolicies, 0);
  assert.equal(empty.identifiedBeneficiaries, 0);
  assert.deepEqual(empty.beneficiaries, []);
  assert.deepEqual(empty.policies, []);
});

test("preserva a relação reconhecida e indica divergência entre relações reconhecidas da mesma pessoa", () => {
  const summary = summarizeBeneficiaryRelations(
    deriveBeneficiaryRelationsByState([
      policy(
        "ATIVA",
        [beneficiary("1", "FILHO"), beneficiary("2", "CÔNJUGE")],
        [beneficiary("1", null), beneficiary("2", "FILHO")],
      ),
    ]),
    ["ATIVA"],
  );
  assert.equal(summary.conflictingBeneficiaries, 1);
  assert.deepEqual(counts(summary.beneficiaries), { child: 1, unknown: 1 });
  assert.deepEqual(counts(summary.policies), { child: 1, unknown: 1 });
});

test("retorna apenas categorias e contagens sem identidade pessoal, texto bruto ou capital", () => {
  const record = {
    ...beneficiary("pessoa-interna-sintetica", "texto livre potencialmente pessoal"),
    nome_beneficiario: "nome-sintetico-privado",
    cpf: "identificador-fiscal-sintetico",
    participacao_beneficiario: 100,
  };
  const aggregates = deriveBeneficiaryRelationsByState([
    policy("ATIVA", [record]),
    {
      state: "ATIVA",
      proposta: {
        itens: [
          {
            coberturas: [
              {
                beneficiarios: [record],
                limites: [{ valor_limite_cobertura: "120000", moeda_limite_cobertura: "USD" }],
              },
            ],
          },
        ],
      },
    },
  ]);
  const summary = summarizeBeneficiaryRelations(aggregates, ["ATIVA"]);
  const serialized = JSON.stringify({ aggregates, summary });
  assert.equal(summary.identifiedBeneficiaries, 2);
  assert.deepEqual(counts(summary.beneficiaries), { unknown: 2 });
  assert.doesNotMatch(
    serialized,
    /pessoa-interna|texto livre|nome-sintetico|identificador-fiscal|participacao|capital|120000|USD/i,
  );
});

test("usa o painel comum para catálogo, DP-22, comparação e exportação", async () => {
  assert.deepEqual(ANALYTICS_MODULES.beneficiaries, {
    tab: "portfolio",
    contract: "active",
    period: null,
    width: "full",
  });
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const [server, catalog, panel, comparison] = await Promise.all([
    read("src/lib/analytics.functions.ts"),
    read("src/components/analytics/dashboard-charts.tsx"),
    read("src/components/analytics/beneficiary-relations-panel.tsx"),
    read("src/routes/_authenticated/analytics_.comparar.tsx"),
  ]);
  assert.match(server, /beneficiaryRelationsByState:\s*deriveBeneficiaryRelationsByState\(/);
  assert.match(catalog, /case "beneficiaries":\s*return[\s\S]+?<BeneficiaryRelations/);
  assert.match(catalog, /useContractScope\("beneficiaries", selection\)/);
  assert.match(
    catalog,
    /<AnalyticsCard\s+title="Relações de beneficiários"[\s\S]+?<BeneficiaryRelationsPanel/,
  );
  assert.match(panel, /summary\.beneficiaries/);
  assert.match(panel, /summary\.policies/);
  assert.match(panel, /Capital segurado por parentesco/);
  assert.match(comparison, /const showsPeriod = supportsPeriodOverride\(chart\.id\)/);
  assert.match(comparison, /showsPeriod && !paymentTimeOptions && \(\s*<DateRangeFilter/);
  assert.match(comparison, /showsPeriod && \(\s*<div[^>]+>\s*\{formatRangeBadge/);
});
