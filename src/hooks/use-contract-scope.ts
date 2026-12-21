import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import {
  contractScopeStorageKey,
  parseStoredContractStates,
  resolveContractStates,
  type ContractScopedModule,
  type PortfolioState,
} from "@/lib/analytics/contract-scope";

const authenticated = getRouteApi("/_authenticated");

export interface ContractScopeProps {
  contractStates?: readonly PortfolioState[];
  onContractStatesChange?: (states: PortfolioState[]) => void;
  persistComparisonDraft?: boolean;
}

function readScope(module: ContractScopedModule, key: string) {
  try {
    return parseStoredContractStates(module, localStorage.getItem(key));
  } catch {
    return resolveContractStates(module);
  }
}

export function useContractScope(
  module: ContractScopedModule,
  { contractStates, onContractStatesChange, persistComparisonDraft }: ContractScopeProps,
) {
  const { user } = authenticated.useRouteContext();
  const storageKey = contractScopeStorageKey(
    user.id,
    module,
    onContractStatesChange ? "comparison-draft" : "dashboard",
  );
  const [stored, setStored] = useState(() => ({
    key: storageKey,
    states: readScope(module, storageKey),
  }));
  const localStates = stored.key === storageKey ? stored.states : readScope(module, storageKey);
  const states =
    !onContractStatesChange || (persistComparisonDraft && !Array.isArray(contractStates))
      ? localStates
      : resolveContractStates(module, Array.isArray(contractStates) ? contractStates : undefined);

  function setStates(next: readonly PortfolioState[]) {
    const normalized = resolveContractStates(module, next);
    onContractStatesChange?.(normalized);
    if (onContractStatesChange && !persistComparisonDraft) return;
    setStored({ key: storageKey, states: normalized });
    try {
      localStorage.setItem(storageKey, JSON.stringify(normalized));
    } catch {
      // An unavailable browser store does not prevent filtering in the open chart.
    }
  }

  return {
    states,
    setStates,
    resetStates: () => setStates(resolveContractStates(module)),
    settingsKey: onContractStatesChange ? undefined : `${storageKey}:display`,
  };
}
