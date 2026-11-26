import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CONTRACT_STATES,
  resolveContractStates,
  type PortfolioState,
} from "@/lib/analytics/contract-scope";

const labels: Record<PortfolioState, string> = {
  ATIVA: "Ativas",
  SUSPENSA: "Suspensas",
  CANCELADA: "Canceladas",
};

export function ContractScopeFilter({
  states,
  setStates,
}: {
  states: readonly PortfolioState[];
  setStates: (next: readonly PortfolioState[]) => void;
}) {
  const scope = states.length === 0 ? "Nenhuma" : states.map((state) => labels[state]).join(", ");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-left text-xs outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>
            <span className="block font-medium">Situação contratual</span>
            <span className="block text-[11px] text-muted-foreground">{scope}</span>
          </span>
          <ChevronDown aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 motion-reduce:animate-none!">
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
          onClick={() => setStates(resolveContractStates())}
          className="mt-1 inline-flex min-h-11 items-center rounded-md text-xs font-medium text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Restaurar padrão
        </button>
      </PopoverContent>
    </Popover>
  );
}
