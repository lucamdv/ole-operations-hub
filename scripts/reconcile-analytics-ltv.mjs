import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildFinancialReadModel, receiptProjectionEvidence } from "../src/lib/analytics/financial-read-model.ts";
import { approvedHistoricalInsured, readInsuredCpf } from "../src/lib/analytics/insured-identity.server.ts";
import { documentLineageId } from "../src/lib/analytics/document-lineage.ts";

function fixtureCpf(alias) {
  assert.ok(Number.isInteger(alias) && alias > 0 && alias < 100000000);
  const sequence = "8" + String(alias).padStart(8, "0");
  const digits = [...sequence].map(Number);
  for (const length of [9, 10]) {
    const weighted = digits.slice(0, length).reduce((sum, digit, i) => sum + digit * (length + 1 - i), 0);
    digits.push(((weighted * 10) % 11) % 10);
  }
  return digits.join("");
}

function rebuildProposal(insured, installments) {
  return {
    partes: (insured ?? []).map(identities => ({
      papel_parte: "SEGURADO",
      documentos_identificacao: identities.map(alias => ({ tipo_identificacao: "CPF", valor_identificacao: fixtureCpf(alias) })),
    })),
    pagamento: {
      parcelas: (installments ?? []).map(([numero_parcela, components]) => ({
        numero_parcela,
        composicao_premio_parcela: components?.map(([moeda_premio, valor_premio]) => ({ moeda_premio, valor_premio })),
      })),
    },
  };
}

const amounts = () => ({ count: 0, usdCents: 0 });
function add(bucket, cents) {
  bucket.count++;
  bucket.usdCents += cents ?? 0;
}

function observedAmount(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const result = Math.round(Number(value) * 100);
  return Number.isSafeInteger(result) ? result : null;
}

export function auditCandidateLtv(input) {
  const policies = input.policies.map(([alias, ids, installments]) => ({
    numero_apolice: String(alias), proposta: rebuildProposal(ids, installments),
  }));
  const endorsements = input.endorsements.map(([alias, numero_endosso, type, ids, installments, description, target, cancellationType]) => {
    const proposta = rebuildProposal(ids, installments);
    return {
      numero_apolice: String(alias), numero_endosso,
      proposta: type ? {
        [`endosso_${type}`]: {
          [`proposta_endosso_${type}`]: {
            proposta, descricao_motivo_endosso: description, numero_endosso_cancelado: target, tipo_cancelamento: cancellationType,
          },
        },
      } : proposta,
    };
  });
  const billing = input.billing.map(([alias, numero_endosso, numero_parcela, status_pagamento, situacao_emissao, data_quitacao, data_vencimento, valor_total], index) => ({
    id: String(index + 1), numero_apolice: String(alias), numero_endosso, numero_parcela,
    status_pagamento, situacao_emissao, data_quitacao, data_vencimento, valor_total,
  }));
  const current = new Map(policies.flatMap(({ numero_apolice, proposta }) => {
    const identity = readInsuredCpf(proposta);
    return identity ? [[numero_apolice, identity]] : [];
  }));
  const conflicts = new Set();
  const inspect = (alias, insured) => {
    const key = String(alias);
    const ids = new Set((insured ?? []).flat());
    if (ids.size > 1 || (current.has(key) && [...ids].some(id => fixtureCpf(id) !== current.get(key)))) conflicts.add(key);
  };
  input.policies.forEach(([alias, insured]) => inspect(alias, insured));
  input.endorsements.forEach(([alias, , , insured]) => inspect(alias, insured));
  const insuredByPolicy = approvedHistoricalInsured(current, endorsements);
  const approvedPredecessors = new Map((input.approved ?? []).map(([policy, predecessor, successor, cancellation]) => [
    documentLineageId(String(policy), successor),
    cancellation ? { predecessorNumber: predecessor, cancellationNumber: cancellation } : predecessor,
  ]));
  const evidence = buildFinancialReadModel(policies, endorsements, billing, {
    asOf: input.as_of, thresholdDays: 10, policyStatuses: new Map(), approvedPredecessors, insuredByPolicy,
  });
  const reconciliation = receiptProjectionEvidence(evidence).reconciliation;
  const observed = new Map(billing.filter(row => row.status_pagamento.trim().toLowerCase().startsWith("total"))
    .map(row => [row.id, { ...row, cents: observedAmount(row.valor_total) }]));
  const gross = [...observed.values()].reduce((total, row) => total + (row.cents ?? 0), 0);
  const unknownAmount = [...observed.values()].filter(row => row.cents === null).length;
  assert.equal(observed.size, Number(input.observed.count));
  assert.equal(gross, Number(input.observed.usd_cents));
  assert.equal(unknownAmount, Number(input.observed.unknown_amount_count));

  const bridge = {
    duplicate: amounts(), indeterminate: amounts(), identityConflict: amounts(), identityMissing: amounts(),
    undatedLtv: amounts(), datedLtv: amounts(),
  };
  const consumed = new Set();
  const counted = new Set();
  const knownIssues = new Map(reconciliation.issues.filter(issue => issue.affectsPayments !== false)
    .flatMap(issue => issue.documentaryIds.map(id => [id, issue.reason])));
  const provenTransfers = amounts();
  const transferDetails = [];
  const eligibleCash = amounts();
  const competenceWithoutProof = amounts();
  const monthly = new Map();
  for (const { payment, documentaryIds, policyId } of reconciliation.obligations) {
    if (!payment) continue;
    const original = observed.get(payment.evidenceId);
    assert.equal(original?.cents, payment.usdCents);
    counted.add(payment.evidenceId);
    const supporting = documentaryIds.filter(id => observed.has(id));
    if (supporting.length > 1) {
      add(provenTransfers, payment.usdCents);
      transferDetails.push({
        policy: policyId,
        document: original.numero_endosso,
        settlementAt: original.data_quitacao,
        creditedDate: payment.date,
        usdCents: payment.usdCents,
        replacements: supporting.filter(id => id !== payment.evidenceId).map(id => observed.get(id).numero_endosso),
      });
    }
    for (const id of supporting) {
      assert.ok(!consumed.has(id));
      consumed.add(id);
      if (id !== payment.evidenceId) add(bridge.duplicate, observed.get(id).cents);
    }
    add(eligibleCash, payment.usdCents);
    if (payment.date) {
      const month = payment.date.slice(0, 7);
      const position = monthly.get(month) ?? amounts();
      add(position, payment.usdCents);
      monthly.set(month, position);
    } else add(competenceWithoutProof, payment.usdCents);
    const classification = insuredByPolicy.has(policyId)
      ? payment.date ? "datedLtv" : "undatedLtv"
      : conflicts.has(policyId) ? "identityConflict" : "identityMissing";
    add(bridge[classification], payment.usdCents);
  }
  const indeterminateRecords = [];
  for (const [id, row] of observed) {
    if (consumed.has(id)) continue;
    add(bridge.indeterminate, row.cents);
    const possibleSuccessorsAlreadyCounted = [...counted].flatMap(key => {
      const candidate = observed.get(key);
      return candidate.numero_apolice === row.numero_apolice &&
        candidate.numero_endosso > row.numero_endosso &&
        candidate.numero_parcela === row.numero_parcela &&
        candidate.data_vencimento === row.data_vencimento &&
        candidate.cents === row.cents
        ? [{ document: candidate.numero_endosso, settlementAt: candidate.data_quitacao }]
        : [];
    });
    indeterminateRecords.push({ row: Number(id), policy: row.numero_apolice, document: row.numero_endosso,
      installment: row.numero_parcela, usdCents: row.cents, reason: knownIssues.get(id) ?? "not-reconciled",
      settlementAt: row.data_quitacao, possibleSuccessorsAlreadyCounted });
  }
  assert.equal(Object.values(bridge).reduce((sum, item) => sum + item.count, 0), observed.size);
  assert.equal(Object.values(bridge).reduce((sum, item) => sum + item.usdCents, 0), gross);
  const candidate = evidence.insuredPayments.ltv;
  assert.equal(candidate.totalUsdCents, bridge.undatedLtv.usdCents + bridge.datedLtv.usdCents);
  const approvedCase = input.g31 ? reconciliation.obligations.filter(obligation => obligation.policyId === String(input.g31))
    .map(obligation => ({
      chain: obligation.documentaryIds.map(id => billing[Number(id) - 1].numero_endosso),
      currentDocument: obligation.currentDocumentaryId === null
        ? null : billing[Number(obligation.currentDocumentaryId) - 1].numero_endosso,
      paymentStatus: obligation.paymentStatus,
    })) : [];
  if (input.g31) {
    const currentDocuments = new Set(approvedCase.map(x => x.currentDocument));
    assert.ok(currentDocuments.has("000003") && currentDocuments.has("000005"),
      "As duas obrigações documentais aprovadas no G31 precisam aparecer separadas.");
  }
  return {
    asOf: input.as_of, observed: { count: observed.size, usdCents: gross, unknownAmountCount: unknownAmount },
    bridge, eligibleCash, provenTransfers, transferDetails, competenceWithoutProof, candidate, approvedCase,
    reconciledReceipts: [...monthly].sort(([a], [b]) => a.localeCompare(b)).map(([month, totals]) => ({ month, ...totals })),
    indeterminateRecords,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , input, output] = process.argv;
  if (!input || !output) throw Error("Informe a fotografia minimizada e o caminho privado do relatório.");
  const evidence = auditCandidateLtv(JSON.parse((await readFile(input, "utf8")).replace(/^\uFEFF/, "")));
  await writeFile(output, JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600 });
  console.log("Ponte reconciliada e registrada no relatório privado.");
}
