import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import {
  summarizeBeneficiaryCapital,
  type BeneficiaryCapitalCoverage,
  type BeneficiaryCapitalByState,
} from "@/lib/analytics/beneficiary-capital";
import {
  summarizeBeneficiaryRelations,
  type BeneficiaryRelationRow,
  type BeneficiaryRelationsByState,
} from "@/lib/analytics/beneficiary-relations";
import type { PortfolioState } from "@/lib/analytics/contract-scope";
import { formatInt, formatUSD } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AnalyticsDataTable } from "./analytics-data-table";

const percent = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});

function BeneficiaryRanking({
  title,
  unit,
  base,
  empty,
  rows,
  barClassName,
}: {
  title: string;
  unit: string;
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
      <p className="mb-3 mt-1 text-xs leading-5 text-muted-foreground">{base}</p>
      {rows.length === 0 ? (
        <p className="py-3 text-xs text-muted-foreground">{empty}</p>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="mb-2 flex justify-between border-b border-border pb-1 text-xs text-muted-foreground"
          >
            <span>Parentesco</span>
            <span>{unit} / % da base</span>
          </div>
          <ol aria-labelledby={titleId} className="space-y-2.5">
            {rows.map(({ relation, label, count, share }) => (
              <li
                key={relation}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1"
              >
                <span className="text-xs leading-5">{label}</span>
                <span className="relative whitespace-nowrap text-right text-xs tabular-nums">
                  <span className="font-semibold">{formatInt(count)}</span>
                  <span className="sr-only"> {unit.toLocaleLowerCase("pt-BR")}, </span>
                  <span className="inline-block min-w-[4rem] pl-2 text-muted-foreground">{percent.format(share)}</span>
                  <span className="sr-only"> da base</span>
                </span>
                <div
                  aria-hidden="true"
                  className="col-span-2 h-1.5 overflow-hidden rounded-full bg-surface-2"
                >
                  <div
                    className={cn("h-full rounded-full", barClassName)}
                    style={{ width: `${share * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

export function BeneficiaryRelationsPanel({
  aggregates,
  capital,
  referenceDate,
  states,
}: {
  aggregates: BeneficiaryRelationsByState;
  capital?: BeneficiaryCapitalByState;
  referenceDate: string;
  states: readonly PortfolioState[];
}) {
  const summary = summarizeBeneficiaryRelations(aggregates, states);
  const emptyScope = states.length === 0;
  const hasPolicies = summary.eligiblePolicies > 0;

  return (
    <div className="@container">
      <p aria-live="polite" className="mb-3 text-xs leading-5 text-muted-foreground">
        {emptyScope ? (
          "Selecione ao menos uma situação contratual."
        ) : hasPolicies ? (
          <>
            {formatInt(summary.policiesWithBeneficiaries)} de {formatInt(summary.eligiblePolicies)}{" "}
            {summary.eligiblePolicies === 1 ? "apólice" : "apólices"} com beneficiários registrados.
            Posição em {referenceDate.split("-").reverse().join("/")}.
          </>
        ) : (
          "Nenhuma apólice nas situações selecionadas."
        )}
      </p>

      {hasPolicies && (
        <div className="grid gap-5 @2xl:grid-cols-2 @2xl:gap-7">
          <BeneficiaryRanking
            title="Beneficiários por parentesco"
            unit="Beneficiários"
            base={`Base de ${formatInt(summary.identifiedBeneficiaries)} ${summary.identifiedBeneficiaries === 1 ? "beneficiário identificado" : "beneficiários identificados"} por apólice.`}
            empty="Nenhum beneficiário com identidade disponível."
            rows={summary.beneficiaries}
            barClassName="bg-primary/85"
          />
          <BeneficiaryRanking
            title="Apólices com beneficiário por parentesco"
            unit="Apólices"
            base={`Base de ${formatInt(summary.eligiblePolicies)} ${summary.eligiblePolicies === 1 ? "apólice elegível" : "apólices elegíveis"}. Uma apólice pode aparecer em várias relações.`}
            empty="Nenhum beneficiário registrado no recorte."
            rows={summary.policies}
            barClassName="bg-info/85"
          />
        </div>
      )}
      {[
        {
          title: "Beneficiários por parentesco",
          unit: "Beneficiários",
          base: summary.identifiedBeneficiaries,
          rows: summary.beneficiaries,
        },
        {
          title: "Apólices com beneficiário por parentesco",
          unit: "Apólices",
          base: summary.eligiblePolicies,
          rows: summary.policies,
        },
      ].map(({ title, unit, base, rows }) => (
        <AnalyticsDataTable
          key={title}
          table={{
            title,
            scope: [
              states.join(", ") || "Sem situações selecionadas",
              "Posição em " + referenceDate,
              "Base: " + base,
            ],
            columns: ["Parentesco", unit, "Participação (%)"],
            rows: rows.map(({ label, count, share }) => [label, count, share * 100]),
          }}
        />
      ))}
      {capital && hasPolicies && <BeneficiaryCapitalPanel data={capital} states={states} />}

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
        <details className="group">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-md font-medium text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
            Como é calculado
            <ChevronDown aria-hidden="true" className="size-3.5 group-open:rotate-180" />
          </summary>
          <p>
            Cada pessoa identificada conta uma vez por apólice. A visão de apólices inclui o
            parentesco registrado mesmo quando falta a identidade do beneficiário. Parentescos
            ausentes, desconhecidos ou divergentes ficam na categoria indeterminada.
          </p>
        </details>
      </div>
    </div>
  );
}

function BeneficiaryCapitalPanel({
  data,
  states,
}: {
  data: BeneficiaryCapitalByState;
  states: readonly PortfolioState[];
}) {
  const [coverage, setCoverage] = useState<BeneficiaryCapitalCoverage>("basicDeath");
  const total = summarizeBeneficiaryCapital(data, states, coverage);
  const money = (cents: number) => formatUSD(cents / 100, { maximumFractionDigits: 2 });
  return (
    <section className="mt-5 space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Capital segurado por parentesco</h3>
        <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          Cobertura
          <select
            value={coverage}
            onChange={(event) => setCoverage(event.target.value as BeneficiaryCapitalCoverage)}
            className="min-h-11 max-w-full rounded-lg border border-border bg-surface px-2 text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="basicDeath">Cobertura básica de morte</option>
            <option value="accidentalDeath">Adicional de morte acidental</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {formatInt(total.allocatedPolicies)} de {formatInt(total.observedPolicies)} apólices com
        esta cobertura e rateio comprovado.
        {total.allocatedPolicies > 0 &&
          total.allocatedPolicies < total.observedPolicies &&
          " Total parcial."}
      </p>
      {total.reviewPolicies > 0 && (
        <p className="text-xs text-muted-foreground">
          {formatInt(total.reviewPolicies)} apólice(s) segregada(s) por divergência em endosso
          posterior.
        </p>
      )}
      <AnalyticsDataTable
        table={{
          title:
            coverage === "basicDeath"
              ? "Cobertura básica de morte"
              : "Adicional de morte acidental",
          scope: [
            states.join(", "),
            `${total.allocatedPolicies} de ${total.observedPolicies} apólices com rateio; ${total.reviewPolicies} em revisão`,
          ],
          columns: ["Parentesco", "Capital alocado (USD)", "Participação (%)"],
          rows: total.rows.map(({ label, count, share }) => [label, count / 100, share * 100]),
        }}
      />
      {total.rows.length ? (
        <>
          <p className="text-sm font-semibold tabular-nums">
            {money(total.usdCents)} em capital rateado
          </p>
          <dl className="divide-y divide-border rounded-lg border border-border px-3">
            {total.rows.map(({ relation, label, count, share }) => (
              <div
                key={relation}
                className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 py-2 text-xs"
              >
                <dt>{label}</dt>
                <dd className="tabular-nums">
                  {money(count)}{" "}
                  <span className="ml-1 text-muted-foreground">{percent.format(share)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Sem capital rateado verificável no recorte.</p>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        Capital registrado na proposta da apólice, em USD. Cada cobertura é apresentada
        separadamente. Divergências documentais conhecidas ficam fora do total.
      </p>
    </section>
  );
}
