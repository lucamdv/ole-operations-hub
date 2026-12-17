import { createHash, createHmac } from "node:crypto";
import type { BillingRecord } from "../billing/status.ts";
import { fortalezaDateKey } from "../kpis/derive.ts";
import { contractStateOf, type PortfolioState } from "./contract-scope.ts";
import { isCivilDate } from "./date-filter.ts";
import { buildFinancialReadModel, receiptClosingPopulation, receiptProjectionEvidence } from "./financial-read-model.ts";
import { approvedHistoricalInsured, readInsuredCpf } from "./insured-identity.server.ts";
import { policyStatusReader } from "./policy-status-reader.ts";
import { prepareInitialReceiptForecast } from "./receipt-forecast-store.server.ts";
import { contractEffectiveDate, EFFECTIVE_DATE_SOURCES, type EffectiveDateSource } from "./contract-effective-date.ts";

type Policy = { id: string; numero_apolice: string; proposta: unknown };
type Endorsement = Policy & { numero_endosso: string };
type Billing = BillingRecord & { id: string; valor_total: string | number | null };

export interface HistoryClaim {
  runId: string;
  leaseToken: string;
  observedAt: string;
  policies: Policy[];
  endorsements: Endorsement[];
  billing: Billing[];
}

type ContractProof = {
  policyId: string;
  documentId: string;
  state: PortfolioState;
  effectiveOn: string;
  source: EffectiveDateSource;
};

export interface StoredEvent {
  policy_id: string;
  subject: string | null;
  state: PortfolioState;
  effective_on: string | null;
  effective_source: string | null;
  first_paid_on: string | null;
  observed_at: string;
}

const nextDay = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const monthOf = (date: string) => date.slice(0, 7);

export function buildProspectiveCapture(
  claim: HistoryClaim,
  secret: string,
  thresholdDays: number,
  approvedPredecessors?: Parameters<typeof buildFinancialReadModel>[3]["approvedPredecessors"],
  proofs: readonly ContractProof[] = [],
  coverageKey = "homolog-synchronized-v1",
) {
  if (Buffer.byteLength(secret) < 32) throw new Error("Chave de pseudonimização inválida.");
  const { policies, endorsements, billing, observedAt } = claim;
  const asOf = fortalezaDateKey(observedAt);
  if (!isCivilDate(asOf)) throw new Error("Data de observação inválida.");
  const tomorrow = nextDay(asOf);
  const closesMonth = monthOf(tomorrow) !== monthOf(asOf);
  const { dedupedBilling, billingByPolicy, statusOf } = policyStatusReader(endorsements, billing, thresholdDays, asOf);
  const policyStatuses = new Map(policies.map(({ numero_apolice }) => [numero_apolice, statusOf(numero_apolice)]));
  const currentIdentity = new Map<string, string>();
  for (const policy of policies) {
    const cpf = readInsuredCpf(policy.proposta);
    if (cpf) currentIdentity.set(policy.numero_apolice, cpf);
  }
  const insured = approvedHistoricalInsured(currentIdentity, endorsements);
  const financial = buildFinancialReadModel(policies, endorsements, dedupedBilling, {
    asOf, thresholdDays, policyStatuses, approvedPredecessors, captureClosingPopulation: closesMonth,
  });

  const firstPaid = new Map<string, string>();
  const unresolvedPayment = new Set<string>();
  for (const row of receiptProjectionEvidence(financial)?.reconciliation.obligations ?? []) {
    if (row.paymentStatus === "indeterminate" || (row.payment && row.payment.date === null)) {
      unresolvedPayment.add(row.policyId);
    }
    const date = row.payment?.date;
    if (date && date <= asOf && row.payment!.usdCents > 0 && date < (firstPaid.get(row.policyId) ?? "9999-12-31")) {
      firstPaid.set(row.policyId, date);
    }
  }

  const documents = new Map([...policies, ...endorsements].map((row) => [row.id, row.numero_apolice]));
  const documentsByNumber = new Map<string, Endorsement[]>();
  for (const document of endorsements) {
    const list = documentsByNumber.get(document.numero_apolice) ?? [];
    list.push(document);
    documentsByNumber.set(document.numero_apolice, list);
  }
  const byPolicy = new Map<string, ContractProof[]>();
  for (const proof of proofs) {
    const current = byPolicy.get(proof.policyId) ?? [];
    current.push(proof);
    byPolicy.set(proof.policyId, current);
  }

  const position = {
    as_of: asOf, active_policies: 0, suspended_policies: 0, cancelled_policies: 0,
    assessed_policies: 0, delinquent_policies: 0, threshold_days: thresholdDays,
    coverage_key: coverageKey, population_count: policies.length, identified_count: insured.size,
  };
  const events = policies.map((policy) => {
    const number = policy.numero_apolice;
    const status = policyStatuses.get(number)!;
    const state = contractStateOf(status);
    if (state === "SUSPENSA") position.suspended_policies += 1;
    else if (state === "CANCELADA") position.cancelled_policies += 1;
    else {
      position.active_policies += 1;
      if (billingByPolicy.get(number)?.some(({ data_vencimento }) => isCivilDate(data_vencimento?.slice(0, 10)))) {
        position.assessed_policies += 1;
        if (status === "INADIMPLENTE") position.delinquent_policies += 1;
      }
    }
    const identity = insured.get(number);
    const subject = identity ? `v1:${createHmac("sha256", secret).update(`analytics-history\0${identity}`).digest("hex")}` : null;
    const candidates = (byPolicy.get(policy.id) ?? []).filter((proof) =>
      EFFECTIVE_DATE_SOURCES.includes(proof.source) && proof.state === state &&
      documents.get(proof.documentId) === number && isCivilDate(proof.effectiveOn) && proof.effectiveOn <= asOf);
    const proof = candidates.length === 1 ? candidates[0] : candidates.length === 0
      ? contractEffectiveDate(documentsByNumber.get(number) ?? [], state, asOf) : null;
    const event = {
      policy_id: policy.id,
      subject,
      state,
      effective_on: proof?.effectiveOn ?? null,
      effective_source: proof?.source ?? null,
      document_id: proof?.documentId ?? null,
      first_paid_on: unresolvedPayment.has(number) ? null : firstPaid.get(number) ?? null,
    };
    const evidence_key = createHash("sha256").update(JSON.stringify(event)).digest("hex");
    return { ...event, evidence_key };
  });

  const opening = prepareInitialReceiptForecast(financial, thresholdDays);
  const openingRisk = financial.forecast.months[0]!.atRiskUsdCents;
  const forecast = opening?.status === "complete" && opening.population ? {
    month: `${opening.month}-01`, as_of: asOf, threshold_days: thresholdDays,
    regular_usd_cents: opening.usdCents - openingRisk, at_risk_usd_cents: openingRisk,
    estimated_usd_cents: opening.estimatedUsdCents, status: opening.status,
    population: opening.population.map((member) => ({ ...member })),
  } : null;
  const closing = financial.forecast.months[1];
  const closingPopulation = receiptClosingPopulation(financial);
  const nextForecast = closesMonth && closing?.status === "complete" && closing.estimatedUsdCents === 0 &&
    closingPopulation?.length && closingPopulation.reduce((sum, row) => sum + row.usdCents, 0) ===
      closing.regularUsdCents + closing.atRiskUsdCents ? {
        month: tomorrow, as_of: asOf, threshold_days: thresholdDays,
        regular_usd_cents: closing.regularUsdCents, at_risk_usd_cents: closing.atRiskUsdCents,
        estimated_usd_cents: 0, status: closing.status, population: closingPopulation,
      } : null;
  return { position, events, forecast, nextForecast };
}

/** Aggregates verified transitions. Missing observation or effective evidence gives no zero. */
export function summarizeProspectiveTransitions(events: readonly StoredEvent[]) {
  const subjects = new Map<string, StoredEvent[]>();
  const identityByPolicy = new Map<string, Set<string | null>>();
  for (const event of events) {
    const identities = identityByPolicy.get(event.policy_id) ?? new Set();
    identities.add(event.subject);
    identityByPolicy.set(event.policy_id, identities);
    if (!event.subject) continue;
    const list = subjects.get(event.subject) ?? [];
    list.push(event);
    subjects.set(event.subject, list);
  }
  const cohorts = new Map<string, { acquiredMonth: string; month: string; churn: number; recoveries: number }>();
  let unresolved = 0;
  for (const rows of subjects.values()) {
    // A later revision may corroborate the date of the previously observed state.
    const statesByPolicy = new Map<string, StoredEvent[]>();
    for (const row of [...rows].sort((a, b) => a.observed_at.localeCompare(b.observed_at))) {
      const states = statesByPolicy.get(row.policy_id) ?? [];
      if (states.at(-1)?.state === row.state) states[states.length - 1] = row;
      else states.push(row);
      statesByPolicy.set(row.policy_id, states);
    }
    const states = [...statesByPolicy.values()].flat();
    const acquired = rows.map((row) => row.first_paid_on).filter(isCivilDate).sort()[0];
    const covered = acquired && states.every((row) => identityByPolicy.get(row.policy_id)?.size === 1 &&
      EFFECTIVE_DATE_SOURCES.some((source) => source === row.effective_source) && isCivilDate(row.effective_on) &&
      row.effective_on <= fortalezaDateKey(row.observed_at)) && [...statesByPolicy.values()].every((trail) =>
        trail.every((row, index) => index === 0 || (trail[index - 1]!.effective_on! < row.effective_on! &&
          (row.state !== "ATIVA" || trail[index - 1]!.state === "ATIVA"))));
    if (!covered) {
      unresolved += 1;
      continue;
    }
    const days = new Map<string, StoredEvent[]>();
    for (const row of states) {
      const date = row.effective_on!;
      const day = days.get(date) ?? [];
      day.push(row);
      days.set(date, day);
    }
    const active = new Set<string>();
    let relationship = false;
    for (const date of [...days.keys()].sort()) {
      const startedActive = active.size > 0;
      const day = days.get(date)!;
      for (const row of day) {
        if (row.state === "ATIVA") active.add(row.policy_id);
        else active.delete(row.policy_id);
      }
      const churn = startedActive && active.size === 0;
      const recovered = !startedActive && active.size > 0 && relationship;
      if (active.size > 0) relationship = true;
      if ((!churn && !recovered) || date < acquired) continue;
      const month = monthOf(date);
      const acquiredMonth = monthOf(acquired);
      const key = `${acquiredMonth}:${month}`;
      const row = cohorts.get(key) ?? { acquiredMonth, month, churn: 0, recoveries: 0 };
      if (churn) row.churn += 1;
      if (recovered) row.recoveries += 1;
      cohorts.set(key, row);
    }
  }
  return { covered: subjects.size - unresolved, unresolved, cohorts: [...cohorts.values()].sort((a, b) =>
    a.acquiredMonth.localeCompare(b.acquiredMonth) || a.month.localeCompare(b.month)) };
}
