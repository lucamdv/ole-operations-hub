import {
  ContextualFilters,
  PanelPeriodFields,
  type PanelPeriodControl,
} from "./contextual-filters";
import { CONTRACT_STATES, type PortfolioState } from "@/lib/analytics/contract-scope";
import { formatPanelPeriod } from "@/lib/analytics/date-filter";

const labels: Record<PortfolioState, string> = {
  ATIVA: "Ativas",
  SUSPENSA: "Suspensas",
  CANCELADA: "Canceladas",
};

export function ContractScopeFilter({
  states,
  setStates,
  resetStates,
  period,
}: {
  states: readonly PortfolioState[];
  setStates: (next: readonly PortfolioState[]) => void;
  resetStates: () => void;
  period?: PanelPeriodControl;
}) {
  const scope =
    states.length === 0
      ? "Nenhuma"
      : states.length === CONTRACT_STATES.length
        ? "Todas as situações"
        : states.map((state) => labels[state]).join(", ");
  return (
    <ContextualFilters
      label={period ? "Filtros do painel" : "Situação contratual"}
      summary={period ? `${scope} · ${formatPanelPeriod(period.value, period.own)}` : scope}
    >
      {period && <PanelPeriodFields period={period} />}
      <div>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Situação contratual</legend>
          {CONTRACT_STATES.map((state) => (
            <label key={state} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={states.includes(state)}
                onChange={(event) =>
                  setStates(
                    event.target.checked
                      ? [...states, state]
                      : states.filter((item) => item !== state),
                  )
                }
                className="size-4 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              />
              {labels[state]}
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          onClick={resetStates}
          className="mt-1 inline-flex min-h-11 items-center rounded-md text-xs font-medium text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Restaurar padrão
        </button>
      </div>
    </ContextualFilters>
  );
}
