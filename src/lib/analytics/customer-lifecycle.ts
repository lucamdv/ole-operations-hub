import { isCivilDate } from "./date-filter.ts";

type Risk = "regular" | "late" | "pre-suspension";
type EndReason = "cancellation" | "suspension";

interface PolicyEventBase {
  policyId: string;
  date: string;
}

export type CustomerPolicyEvent = PolicyEventBase &
  ({ type: "start" } | { type: "end"; reason: EndReason } | { type: "risk"; risk: Risk });

type LifecycleEvent<T extends CustomerPolicyEvent["type"]> = Extract<
  CustomerPolicyEvent,
  { type: T }
>;

function eventsOfType<T extends "end" | "risk">(day: CustomerPolicyEvent[], type: T) {
  const byPolicy = new Map<string, LifecycleEvent<T>[]>();
  for (const event of day) {
    if (event.type !== type) continue;
    const previous = byPolicy.get(event.policyId) ?? [];
    previous.push(event as LifecycleEvent<T>);
    byPolicy.set(event.policyId, previous);
  }
  return byPolicy;
}

/** Uma linha do tempo por cliente estável. A unidade de fechamento é a data civil efetiva. */
export function deriveCustomerLifecycle(
  events: readonly CustomerPolicyEvent[],
  confirmedPaymentDates: readonly string[] = [],
) {
  const days = new Map<string, CustomerPolicyEvent[]>();
  const issues: CustomerPolicyEvent[] = [];
  for (const event of events) {
    if (!event.policyId || !isCivilDate(event.date)) {
      issues.push(event);
      continue;
    }
    const day = days.get(event.date) ?? [];
    day.push(event);
    days.set(event.date, day);
  }
  const active = new Map<string, Risk | "indeterminate">();
  const ended = new Set<string>();
  const churn: Array<{
    date: string;
    cause: "cancellation" | "delinquency" | "mixed" | "undetermined";
  }> = [];
  const recoveries: string[] = [];
  const acquiredOn = confirmedPaymentDates.filter(isCivilDate).sort()[0] ?? null;
  let hasPreviousRelationship = false;

  for (const date of [...days.keys()].sort()) {
    const day = days.get(date)!;
    const wasActive = active.size > 0;
    const reasons = new Set<EndReason>();
    let conflictingEnd = false;
    for (const event of day) {
      if (event.type !== "start") continue;
      if (ended.has(event.policyId)) issues.push(event);
      else if (!active.has(event.policyId)) active.set(event.policyId, "regular");
    }
    for (const [policyId, entries] of eventsOfType(day, "end")) {
      if (!active.delete(policyId)) {
        issues.push(...entries);
        continue;
      }
      ended.add(policyId);
      const endReasons = new Set(entries.map((event) => event.reason));
      if (endReasons.size > 1) {
        issues.push(...entries);
        conflictingEnd = true;
      } else {
        reasons.add(entries[0]!.reason);
      }
    }
    for (const [policyId, entries] of eventsOfType(day, "risk")) {
      if (!active.has(policyId)) {
        issues.push(...entries);
        continue;
      }
      const riskStates = new Set(entries.map((event) => event.risk));
      if (riskStates.size > 1) {
        issues.push(...entries);
        active.set(policyId, "indeterminate");
      } else {
        active.set(policyId, entries[0]!.risk);
      }
    }
    if (wasActive && active.size === 0) {
      const cause = conflictingEnd
        ? "undetermined"
        : reasons.size > 1
          ? "mixed"
          : reasons.has("suspension")
            ? "delinquency"
            : "cancellation";
      churn.push({ date, cause });
    }
    if (!wasActive && active.size > 0) {
      if (hasPreviousRelationship) recoveries.push(date);
      hasPreviousRelationship = true;
    }
  }

  const risks = new Set(active.values());
  return {
    acquiredOn,
    churn,
    recoveries,
    active: active.size > 0,
    risk:
      active.size === 0
        ? null
        : risks.has("indeterminate")
          ? "indeterminate"
          : risks.has("pre-suspension")
            ? "pre-suspension"
            : risks.has("late")
              ? "late"
              : "regular",
    issues,
  } as const;
}
