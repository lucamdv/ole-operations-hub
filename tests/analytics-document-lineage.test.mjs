import assert from "node:assert/strict";
import test from "node:test";

import { buildDocumentLineage, documentLineageId } from "../src/lib/analytics/document-lineage.ts";

const base = "123456789012345678901234";
const policy = `${base}000000`;
const doc = (sequence) => `${base}${String(sequence).padStart(6, "0")}`;
const signal = (number, type, fields = {}) => ({
  policyNumber: policy,
  documentNumber: String(number),
  type,
  ...fields,
});
const cancel = (sequence, predecessor, fields = {}) =>
  signal(sequence, "C", {
    cancelledDocumentNumber: String(predecessor),
    cancellationType: "SUBSTITUICAO",
    ...fields,
  });
const replace = (sequence, predecessor, fields = {}) =>
  signal(sequence, "A", {
    description: `Este endosso modifica os termos do seguro, substituindo o documento nº ${doc(predecessor)}, anteriormente cancelado.`,
    ...fields,
  });

test("normaliza o mesmo documento em um número curto ou completo da própria apólice", () => {
  assert.equal(documentLineageId(` ${policy} `, " 42 "), `${base}:000042`);
  assert.equal(documentLineageId(base, doc(42)), `${base}:000042`);
  assert.equal(documentLineageId(doc(18), doc(42)), `${base}:000042`);
  assert.equal(documentLineageId(policy, `9${doc(42).slice(1)}`), null);
  assert.equal(documentLineageId(policy, ""), null);
});

test("vincula o alvo explícito do A ao C anterior mesmo havendo outro C mais próximo", () => {
  const { edges, unresolved } = buildDocumentLineage([
    replace(5, 0, { description: `Substituindo  o documento N.º ${doc(0)}. Fatura de 1/5.` }),
    cancel(4, 1),
    cancel(2, doc(0), {
      cancellationType: " substituição ",
      description: `Este endosso cancela os efeitos do seguro do documento ${doc(0)} a partir desta data.`,
    }),
  ]);
  assert.deepEqual(edges, [
    {
      predecessorId: `${base}:000000`,
      successorId: `${base}:000005`,
      cancellationId: `${base}:000002`,
    },
  ]);
  assert.equal(unresolved.get(`${base}:000001`), "missing-replacement");
  assert.equal(unresolved.has(`${base}:000005`), false);
});

test("preserva duas obrigações do padrão G31, inclusive em uma substituição posterior", () => {
  const signals = [
    replace(7, 3),
    cancel(6, 3),
    replace(5, 1),
    cancel(4, 1),
    replace(3, 0),
    cancel(2, 0),
  ];
  const result = buildDocumentLineage(signals);
  assert.deepEqual(result.edges, [
    {
      predecessorId: `${base}:000000`,
      successorId: `${base}:000003`,
      cancellationId: `${base}:000002`,
    },
    {
      predecessorId: `${base}:000001`,
      successorId: `${base}:000005`,
      cancellationId: `${base}:000004`,
    },
    {
      predecessorId: `${base}:000003`,
      successorId: `${base}:000007`,
      cancellationId: `${base}:000006`,
    },
  ]);
  assert.equal(result.unresolved.size, 0);
  assert.deepEqual(result, buildDocumentLineage([...signals].reverse()));
});

test("um A sem descrição não recebe o vínculo pela posição na sequência", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(2, 1),
    signal(3, "A"),
    signal(4, "A", { description: "Faturamento referente ao período de 01/01 a 01/02." }),
  ]);
  assert.deepEqual(edges, []);
  assert.deepEqual([...unresolved], [[`${base}:000001`, "missing-replacement"]]);
});

test("a descrição de substituição sem número interpretável fica indeterminada", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(2, 1),
    signal(3, "A", { description: "Substituindo o documento nº a confirmar." }),
  ]);
  assert.deepEqual(edges, []);
  assert.equal(unresolved.get(`${base}:000003`), "invalid-reference");
});

test("uma descrição com duas referências explícitas não escolhe uma delas", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(3, 1),
    cancel(4, 2),
    replace(5, 1, {
      description: `Substituindo o documento nº ${doc(1)} ou substituindo o documento nº ${doc(2)}.`,
    }),
  ]);
  assert.deepEqual(edges, []);
  assert.deepEqual(
    [...unresolved],
    [
      [`${base}:000001`, "conflicting-evidence"],
      [`${base}:000002`, "conflicting-evidence"],
      [`${base}:000005`, "conflicting-evidence"],
    ],
  );
});

test("um alvo estruturado de C divergente da descrição impede o vínculo", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(3, 1, {
      description: `Este endosso cancela os efeitos do seguro do documento ${doc(2)}.`,
    }),
    replace(4, 1),
  ]);
  assert.deepEqual(edges, []);
  assert.equal(unresolved.get(`${base}:000001`), "conflicting-evidence");
  assert.equal(unresolved.get(`${base}:000002`), "conflicting-evidence");
  assert.equal(unresolved.get(`${base}:000004`), "conflicting-evidence");
});

test("um C de inadimplência não prova uma substituição", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(2, 1, { cancellationType: "Contratual", description: "Cancela por inadimplência." }),
    replace(3, 1),
  ]);
  assert.deepEqual(edges, []);
  assert.equal(unresolved.get(`${base}:000001`), "conflicting-evidence");
  assert.equal(unresolved.get(`${base}:000003`), "conflicting-evidence");
});

test("o motivo explícito do C corrobora o alvo quando o tipo está ausente", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(2, 1, { cancellationType: null, description: `Substituindo o documento nº ${doc(1)}.` }),
    replace(3, 1),
  ]);
  assert.deepEqual(edges, [
    {
      predecessorId: `${base}:000001`,
      successorId: `${base}:000003`,
      cancellationId: `${base}:000002`,
    },
  ]);
  assert.equal(unresolved.size, 0);
});

test("uma descrição estrangeira e um C posterior não comprovam a cadeia", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(5, 1),
    replace(3, 1),
    replace(4, 1, { description: `Substituindo o documento nº 9${doc(1).slice(1)}.` }),
  ]);
  assert.deepEqual(edges, []);
  assert.equal(unresolved.get(`${base}:000003`), "missing-cancellation");
  assert.equal(unresolved.get(`${base}:000004`), "invalid-reference");
});

test("sucessoras concorrentes não recebem o mesmo predecessor", () => {
  const { edges, unresolved } = buildDocumentLineage([cancel(2, 1), replace(4, 1), replace(3, 1)]);
  assert.deepEqual(edges, []);
  assert.deepEqual(
    [...unresolved],
    [
      [`${base}:000001`, "conflicting-evidence"],
      [`${base}:000003`, "conflicting-evidence"],
      [`${base}:000004`, "conflicting-evidence"],
    ],
  );
});

test("cópias do mesmo sinal são idempotentes", () => {
  const signals = [cancel(2, 1), replace(3, 1)];
  const result = buildDocumentLineage([...signals, ...signals]);
  assert.equal(result.edges.length, 1);
  assert.equal(result.unresolved.size, 0);
  assert.deepEqual(result, buildDocumentLineage(signals));
});

test("confirmação operacional explícita complementa um A sem referência", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(2, 1),
    signal(3, "A", {
      description: "Faturamento do período contratado.",
      approvedPredecessor: doc(1),
    }),
  ]);
  assert.deepEqual(edges, [
    {
      predecessorId: `${base}:000001`,
      successorId: `${base}:000003`,
      cancellationId: `${base}:000002`,
    },
  ]);
  assert.equal(unresolved.size, 0);
});

test("confirmação operacional divergente da descrição impede o vínculo", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(3, 1),
    replace(4, 1, { approvedPredecessor: doc(2) }),
  ]);
  assert.deepEqual(edges, []);
  assert.deepEqual(
    [...unresolved],
    [
      [`${base}:000001`, "conflicting-evidence"],
      [`${base}:000002`, "conflicting-evidence"],
      [`${base}:000004`, "conflicting-evidence"],
    ],
  );
});

test("confirmação operacional ainda requer o C anterior com o mesmo alvo", () => {
  const { edges, unresolved } = buildDocumentLineage([
    cancel(3, 2),
    signal(4, "A", { approvedPredecessor: doc(1) }),
  ]);
  assert.deepEqual(edges, []);
  assert.equal(unresolved.get(`${base}:000004`), "missing-cancellation");
});
