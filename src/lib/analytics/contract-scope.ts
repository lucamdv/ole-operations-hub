import type { PolicyStatus } from "../policies/status.ts";
import type { PortfolioStatusSummary } from "./dashboard-core.ts";
import { ANALYTICS_MODULES, type ContractScopedModule } from "./module-config.ts";

export type { ContractScopedModule } from "./module-config.ts";

export const CONTRACT_STATES = ["ATIVA", "SUSPENSA", "CANCELADA"] as const;

export type PortfolioState = (typeof CONTRACT_STATES)[number];

export function contractStateOf(status: PolicyStatus): PortfolioState {
  return status === "SUSPENSA" || status === "CANCELADA" ? status : "ATIVA";
}

/** Only an absent selection receives the default. An explicit empty scope stays empty. */
export function resolveContractStates(
  module: ContractScopedModule,
  selection?: readonly unknown[],
): PortfolioState[] {
  return selection === undefined
    ? ANALYTICS_MODULES[module].contract === "all"
      ? [...CONTRACT_STATES]
      : ["ATIVA"]
    : CONTRACT_STATES.filter((state) => selection.includes(state));
}

export function contractScopeStorageKey(
  userId: string,
  module: ContractScopedModule,
  context = "dashboard",
) {
  return `ole.analytics.contract-scope.v1:${userId}:${context}:${module}`;
}

export function parseStoredContractStates(
  module: ContractScopedModule,
  stored: string | null,
): PortfolioState[] {
  try {
    const value: unknown = JSON.parse(stored ?? "null");
    return resolveContractStates(module, Array.isArray(value) ? value : undefined);
  } catch {
    return resolveContractStates(module);
  }
}

export function scopePortfolioStatus(
  totals: PortfolioStatusSummary,
  selected: readonly PortfolioState[],
): PortfolioStatusSummary {
  const activePolicies = selected.includes("ATIVA") ? totals.activePolicies : 0;
  const suspendedPolicies = selected.includes("SUSPENSA") ? totals.suspendedPolicies : 0;
  const cancelledPolicies = selected.includes("CANCELADA") ? totals.cancelledPolicies : 0;
  return {
    activePolicies,
    suspendedPolicies,
    cancelledPolicies,
    totalPolicies: activePolicies + suspendedPolicies + cancelledPolicies,
  };
}
