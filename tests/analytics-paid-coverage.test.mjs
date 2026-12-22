import assert from "node:assert/strict";
import test from "node:test";
import { buildFinancialReadModel } from "../src/lib/analytics/financial-read-model.ts";
import {
  coverageMatrix,
  anniversary,
} from "../src/lib/analytics/paid-coverage.ts";

function model(events, asOf = "2026-12-22", statuses = {}, prepare = () => {}) {
  const policies = [],
    docs = [],
    billing = [];
  for (const [id, seq, start, end, paid, reason = "FATURA", target] of events) {
    const policy = id.padEnd(30, "0"),
      number = String(seq).padStart(6, "0");
    const proposal = {
      datas: { inicio_vigencia: start, fim_vigencia: end },
      pagamento: {
        parcelas: [
          {
            numero_parcela: "1",
            composicao_premio_parcela: [
              { moeda_premio: "USD", valor_premio: 100 },
            ],
          },
        ],
      },
      itens: [
        {
          coberturas: [
            {
              datas: {
                inicio_vigencia_cobertura: start,
                fim_vigencia_cobertura: end,
              },
            },
          ],
        },
      ],
    };
    const fields = { numero_apolice: policy, numero_endosso: number };
    if (!seq) policies.push({ ...fields, proposta: proposal });
    if (reason === "C") {
      docs.push({
        ...fields,
        proposta: {
          endosso_C: {
            proposta_endosso_C: {
              numero_endosso_cancelado: target,
              tipo_cancelamento: "SUBSTITUICAO",
            },
          },
        },
      });
      continue;
    }
    docs.push({
      ...fields,
      proposta: seq
        ? {
            endosso_A: {
              proposta_endosso_A: {
                motivo_endosso: reason,
                proposta: proposal,
                descricao_motivo_endosso: target
                  ? "Substituindo o documento nº " +
                    policy.slice(0, -6) +
                    target
                  : "",
              },
            },
          }
        : proposal,
    });
    billing.push({
      ...fields,
      id: policy + number,
      numero_parcela: "1",
      valor_total: 100,
      status_pagamento: paid ? "Total" : "Aberta",
      situacao_emissao: "Ativa",
      data_vencimento: start,
      data_quitacao: paid ? paid + "T12:00:00-03:00" : null,
    });
  }
  prepare(policies, docs, billing);
  const data = buildFinancialReadModel(policies, docs, billing, {
    asOf,
    thresholdDays: 10,
    insuredByPolicy: new Map(
      policies.map((p) => [p.numero_apolice, "same-cpf"]),
    ),
    policyStatuses: new Map(
      policies.map((p) => [
        p.numero_apolice,
        statuses[p.numero_apolice[0]] ?? "PAGA",
      ]),
    ),
  });
  assert.ok(data.paidCoverage);
  assert.doesNotMatch(
    JSON.stringify(data.paidCoverage),
    /same-cpf|100000000000000000000000000000/,
  );
  return data.paidCoverage;
}

test("aniversário com dia original, inclusive após fevereiro", () => {
  assert.equal(anniversary("2024-01-31", 1), "2024-02-29");
  assert.equal(anniversary("2024-01-31", 2), "2024-03-31");
  assert.equal(anniversary("2026-07-31", 2), "2026-09-30");
});
test("recontratação, anual, lacuna real, baixa posterior e recorte", () => {
  const data = model([
    ["1", 0, "2026-01-02", "2026-02-02", "2026-06-01"],
    ["1", 1, "2026-02-02", "2026-03-02", null],
    ["1", 2, "2026-03-02", "2026-04-02", "2026-06-01"],
    ["2", 0, "2026-01-08", "2027-01-08", "2026-01-08"],
    ["3", 0, "2026-01-09", "2026-02-09", null],
  ]);
  const [row] = coverageMatrix(data);
  assert.equal(row.contracts, 2);
  assert.deepEqual(
    row.cells.slice(0, 4).map((c) => c?.paid),
    [2, 1, 2, 1],
  );
  assert.equal(coverageMatrix(data, "monthly")[0].cells[1].paid, 0);
  assert.equal(coverageMatrix(data, "annual")[0].cells[11].paid, 1);
  assert.equal(coverageMatrix(data, "all", "2026-01-03")[0].contracts, 1);
});
test("aniversário ainda futuro não reduz o percentual", () => {
  const data = model([
    ["1", 0, "2026-11-28", "2027-11-28", "2026-11-28"],
    ["2", 0, "2026-11-01", "2027-11-01", "2026-11-01"],
  ]);
  const [row] = coverageMatrix(data);
  assert.equal(row.cells[1].eligible, 1);
  assert.equal(row.cells[1].percent, 100);
  assert.equal(row.cells[2], null);
});
test("substituição quitada preserva M0 e uma única contratação", () => {
  const data = model([
    ["1", 0, "2026-03-01", "2026-04-01", null],
    ["1", 1, null, null, null, "C", "000000"],
    ["1", 2, "2026-03-01", "2026-04-01", "2026-04-08", "AJUSTE", "000000"],
  ]);
  const [row] = coverageMatrix(data);
  assert.equal(row.month, "2026-03");
  assert.equal(row.cells[1].paid, 0);
});
test("encerramento comprovado limita a anuidade sem retirar a aquisição", () => {
  const events = [["1", 0, "2026-01-10", "2027-01-10", "2026-01-10"]];
  const cancelled = { 1: "CANCELADA" };
  const [unknown] = coverageMatrix(model(events, "2026-11-01", cancelled));
  assert.equal(unknown.cells[0].paid, 1);
  assert.equal(unknown.cells[1].uncertain, 1);
  assert.equal(unknown.cells[1].percent, null);
  events.push(
    ["1", 1, null, null, null, "C", "000000"],
    ["1", 2, "2026-01-10", "2026-04-10", "2026-04-10", "RESILICAO", "000000"],
  );
  const [row] = coverageMatrix(model(events, "2026-11-01", cancelled));
  assert.equal(row.cells[2].paid, 1);
  assert.equal(row.cells[3].eligible, 1);
  assert.equal(row.cells[3].percent, 0);
});
test("a cobertura até 01/10 inclui 30/09 sem inventar uma fatura", () => {
  const [row] = coverageMatrix(
    model([
      ["1", 0, "2026-07-31", "2026-08-31", "2026-08-05"],
      ["1", 1, "2026-08-31", "2026-10-01", "2026-09-01"],
    ]),
  );
  assert.deepEqual(
    row.cells.slice(0, 4).map((c) => c.paid),
    [1, 1, 1, 0],
  );
});
test("ajuste administrativo isolado não cria uma renovação e uma anuidade não vaza dados futuros", () => {
  const data = model(
    [
      ["1", 0, "2026-01-01", "2026-02-01", "2026-01-01"],
      ["1", 1, "2026-02-01", "2026-03-01", "2026-02-01", "AJUSTE"],
      ["2", 0, "2026-01-01", "2027-01-01", "2026-01-01"],
    ],
    "2026-02-01",
  );
  const [row] = coverageMatrix(data, "monthly");
  assert.equal(row.cells[1].uncertain, 1);
  assert.equal(row.cells[1].paid, 0);
  assert.equal(coverageMatrix(data, "annual")[0].cells[2], null);
  assert.equal(data.buckets.find((b) => b.frequency === "annual").paid[2], 0);
});
test("cobertura inicial inválida não vira aquisição", () => {
  const data = model([["1", 0, "2026-01-01", null, "2026-01-01"]]);
  assert.equal(data.excluded, 1);
  assert.deepEqual(coverageMatrix(data), []);
});

test("o retrato atual não desloca o M0 nem invalida o prêmio histórico", () => {
  const events = [
    ["1", 0, "2026-05-07", "2026-06-07", "2026-05-08"],
    ["1", 1, "2026-06-07", "2026-07-07", "2026-06-15"],
  ];
  const data = model(events, undefined, {}, (p, d) => {
    p[0].proposta = structuredClone(
      d[1].proposta.endosso_A.proposta_endosso_A.proposta,
    );
    p[0].proposta.pagamento.parcelas[0].composicao_premio_parcela[0].valor_premio = 99;
  });
  assert.equal(data.buckets[0]?.date, "2026-05-07");
  assert.equal(data.buckets[0]?.paid[1], 1);
});
test("sem o original histórico a posição atual não comprova aquisição", () => {
  const data = model(
    [["1", 0, "2026-01-01", "2026-02-01", "2026-01-01"]],
    undefined,
    {},
    (_, d) => d.pop(),
  );
  assert.equal(data.buckets.length, 0);
  assert.equal(data.excluded, 1);
});
test("vencimento repetido não mistura duas coberturas pagas distintas", () => {
  const data = model(
    [
      ["1", 0, "2026-01-01", "2026-02-01", "2026-01-01"],
      ["1", 1, "2026-02-01", "2026-03-01", "2026-02-01"],
    ],
    undefined,
    {},
    (_, d, b) => (b[1].data_vencimento = b[0].data_vencimento),
  );
  assert.deepEqual(data.buckets[0]?.paid.slice(0, 2), [1, 1]);
});
test("a anuidade com troca de beneficiário continua sendo uma única contratação", () => {
  const data = model([
    ["1", 0, "2026-01-01", "2027-01-01", null],
    ["1", 1, null, null, null, "C", "000000"],
    ["1", 2, "2026-01-01", "2027-01-01", "2026-02-01", "AJUSTE", "000000"],
    ["1", 3, null, null, null, "C", "000002"],
    ["1", 4, "2026-01-01", "2027-01-01", "2026-05-01", "AJUSTE"],
  ]);
  const [row] = coverageMatrix(data, "annual");
  assert.equal(row?.contracts, 1);
  assert.equal(row?.cells[11].paid, 1);
});
test("anulação expressa do original impede reaproveitar a baixa anterior", () => {
  const data = model(
    [
      ["1", 0, "2026-01-01", "2026-02-01", "2026-01-01"],
      ["1", 1, null, null, null, "C", "000000"],
    ],
    undefined,
    {},
    (_, d) =>
      (d[1].proposta.endosso_C.proposta_endosso_C.tipo_cancelamento =
        "ANULACAO"),
  );
  assert.deepEqual(data.buckets, []);
});
test("anulação da última fatura preserva os períodos pagos anteriores", () => {
  const data = model(
    [
      ["1", 0, "2026-09-09", "2026-10-09", "2026-09-09"],
      ["1", 1, "2026-10-09", "2026-11-09", "2026-10-11"],
      ["1", 2, "2026-11-09", "2026-12-09", null],
      ["1", 3, null, null, null, "C", "000002"],
    ],
    undefined,
    { 1: "CANCELADA" },
    (_, docs) => {
      Object.assign(docs[3].proposta.endosso_C.proposta_endosso_C, {
        motivo_endosso: "RESILICAO",
        tipo_cancelamento: "ANULACAO",
      });
    },
  );
  assert.deepEqual(
    coverageMatrix(data)[0]
      .cells.slice(0, 3)
      .map((c) => c.percent),
    [100, 100, 0],
  );
});
test("não conta valor divergente ou estornado como cobertura", () => {
  for (const change of [
    { valor_total: 50 },
    { situacao_emissao: "Estornada" },
  ]) {
    const data = model(
      [["1", 0, "2026-01-01", "2026-02-01", "2026-01-02"]],
      undefined,
      {},
      (_, d, b) => Object.assign(b[0], change),
    );
    assert.equal(data.buckets.length, 0);
  }
});
test("o predecessor comprovado prevalece sobre coincidência de datas", () => {
  const data = model([
    ["1", 0, "2026-01-01", "2026-02-01", null],
    ["1", 1, "2026-02-01", "2026-03-01", null],
    ["1", 2, null, null, null, "C", "000000"],
    ["1", 3, null, null, null, "C", "000001"],
    ["1", 4, "2026-01-01", "2026-02-01", "2026-02-19", "AJUSTE", "000001"],
  ]);
  assert.equal(data.buckets.length, 0);
});
test("uma fatura substituta deslocada não paga um novo aniversário", () => {
  const data = model([
    ["1", 0, "2026-01-01", "2026-02-01", "2026-01-01"],
    ["1", 1, "2026-02-01", "2026-03-01", null],
    ["1", 2, null, null, null, "C", "000001"],
    ["1", 3, "2026-03-01", "2026-04-01", "2026-03-01", "FATURA", "000001"],
  ]);
  assert.equal(data.buckets[0].paid[2], 0);
  assert.equal(data.buckets[0].uncertain[1], 1);
});
test("o elo final comprovado preserva o M0 após duas substituições da mesma cobertura", () => {
  const data = model([
    ["1", 0, "2026-03-01", "2026-04-01", null],
    ["1", 1, null, null, null, "C", "000000"],
    ["1", 2, "2026-03-01", "2026-04-01", null, "RESILICAO"],
    ["1", 3, null, null, null, "C", "000002"],
    ["1", 4, "2026-03-01", "2026-04-01", "2026-05-01", "FATURA", "000002"],
  ]);
  assert.equal(data.buckets[0]?.date, "2026-03-01");
});
