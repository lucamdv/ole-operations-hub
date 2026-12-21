import { dedupeBillingRecords, type BillingRecord } from "../billing/status.ts";
import { policyEndorsementSignal } from "../excelsior/translate.ts";
import { derivePolicyStatus, type PolicyEndorsementSignal } from "../policies/status.ts";

export function policyStatusReader<T extends BillingRecord>(
  emissions: readonly Parameters<typeof policyEndorsementSignal>[0][],
  billing: readonly T[],
  delinquencyAfterDays: number,
  referenceDate: string,
) {
  const dedupedBilling = dedupeBillingRecords([...billing]);
  const billingByPolicy = new Map<string, T[]>();
  for (const row of dedupedBilling) {
    const rows = billingByPolicy.get(row.numero_apolice) ?? [];
    rows.push(row);
    billingByPolicy.set(row.numero_apolice, rows);
  }
  const signalsByPolicy = new Map<string, PolicyEndorsementSignal[]>();
  for (const emission of emissions) {
    const signals = signalsByPolicy.get(emission.numero_apolice) ?? [];
    signals.push(policyEndorsementSignal(emission));
    signalsByPolicy.set(emission.numero_apolice, signals);
  }
  const classificationOf = (policy: string) => derivePolicyStatus(
      billingByPolicy.get(policy) ?? [], signalsByPolicy.get(policy) ?? [],
      { delinquencyAfterDays, referenceAt: `${referenceDate}T12:00:00Z` },
    );
  return {
    dedupedBilling,
    billingByPolicy,
    classificationOf,
    statusOf: (policy: string) => classificationOf(policy).status,
  };
}
