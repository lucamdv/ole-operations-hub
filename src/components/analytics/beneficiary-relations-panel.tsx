import { ChevronDown } from "lucide-react";
import { useId } from "react";
import {
  summarizeBeneficiaryRelations,
  type BeneficiaryRelationRow,
  type BeneficiaryRelationsByState,
} from "@/lib/analytics/beneficiary-relations";
import type { PortfolioState } from "@/lib/analytics/contract-scope";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

const percent = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});

function BeneficiaryRanking({
  title,
  base,
  empty,
  rows,
  barClassName,
}: {
  title: string;
  base: string;
  empty: string;
  rows: BeneficiaryRelationRow[];
  barClassName: string;
}) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="min-w-0">
      <h3 id={titleId} className="text-sm font-semibold">
        {title}
      </h3>
      <p className="mb-4 mt-1 text-xs leading-5 text-muted-foreground">{base}</p>
      {rows.length === 0 ? (
        <p className="py-3 text-xs text-muted-foreground">{empty}</p>
      ) : (
        <ol aria-labelledby={titleId} className="space-y-3.5">
          {rows.map(({ relation, label, count, share }) => (
            <li
              key={relation}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1"
            >
              <span className="text-xs leading-5">{label}</span>
              <span className="whitespace-nowrap text-right text-xs tabular-nums">
                <span className="font-semibold">{formatInt(count)}</span>
                <span className="pl-2 text-muted-foreground">{percent.format(share)}</span>
              </span>
              <div
                aria-hidden="true"
                className="col-span-2 h-2 overflow-hidden rounded-full bg-surface-2"
              >
                <div
                  className={cn("h-full rounded-full", barClassName)}
                  style={{ width: `${share * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function BeneficiaryRelationsPanel({
  aggregates,
  referenceDate,
  states,
}: {
  aggregates: BeneficiaryRelationsByState;
  referenceDate: string;
  states: readonly PortfolioState[];
}) {
  const summary = summarizeBeneficiaryRelations(aggregates, states);
  const emptyScope = states.length === 0;
  const hasPolicies = summary.eligiblePolicies > 0;

  return (
    <div className="@container">
      <p aria-live="polite" className="mb-5 text-xs leading-5 text-muted-foreground">
        {emptyScope ? (
          "Selecione ao menos uma situação contratual."
        ) : hasPolicies ? (
          <>
            {formatInt(summary.policiesWithBeneficiaries)} de {formatInt(summary.eligiblePolicies)}{" "}
            {summary.eligiblePolicies === 1 ? "apólice" : "apólices"} com beneficiários registrados.
            Posição em{" "}
            {referenceDate.split("-").reverse().join("/")}.
          </>
        ) : (
          "Nenhuma apólice nas situações selecionadas."
        )}
      </p>

      {hasPolicies && (
        <div className="grid gap-6 @2xl:grid-cols-2 @2xl:gap-8">
          <BeneficiaryRanking
            title="Beneficiários por parentesco"
            base={`Base de ${formatInt(summary.identifiedBeneficiaries)} ${summary.identifiedBeneficiaries === 1 ? "beneficiário identificado" : "beneficiários identificados"} por apólice.`}
            empty="Nenhum beneficiário com identidade disponível."
            rows={summary.beneficiaries}
            barClassName="bg-primary/85"
          />
          <BeneficiaryRanking
            title="Apólices por parentesco"
            base={`Base de ${formatInt(summary.eligiblePolicies)} ${summary.eligiblePolicies === 1 ? "apólice elegível" : "apólices elegíveis"}. Uma apólice pode aparecer em várias relações.`}
            empty="Nenhum beneficiário registrado no recorte."
            rows={summary.policies}
            barClassName="bg-info/85"
          />
        </div>
      )}

      <div className="mt-5 space-y-1 border-t border-border pt-2 text-xs leading-5 text-muted-foreground">
        {summary.entriesWithoutIdentity > 0 && (
          <p>
            {formatInt(summary.entriesWithoutIdentity)}{" "}
            {summary.entriesWithoutIdentity === 1
              ? "registro sem identidade ficou fora"
              : "registros sem identidade ficaram fora"}{" "}
            da contagem de beneficiários.
          </p>
        )}
        {summary.conflictingBeneficiaries > 0 && (
          <p>
            {formatInt(summary.conflictingBeneficiaries)}{" "}
            {summary.conflictingBeneficiaries === 1
              ? "beneficiário com parentescos divergentes aparece"
              : "beneficiários com parentescos divergentes aparecem"}{" "}
            na categoria indeterminada.
          </p>
        )}
        <p>Capital segurado em validação.</p>
        <details className="group">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-md font-medium text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
            Como é calculado
            <ChevronDown aria-hidden="true" className="size-3.5 group-open:rotate-180" />
          </summary>
          <p>
            Cada pessoa identificada conta uma vez por apólice. A visão de apólices inclui o
            parentesco registrado mesmo quando falta a identidade do beneficiário. Parentescos
            ausentes, desconhecidos ou divergentes ficam na categoria indeterminada. A distribuição
            do capital depende da validação das regras de participação e dos limites de cobertura.
          </p>
        </details>
      </div>
    </div>
  );
}
