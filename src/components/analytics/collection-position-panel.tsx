import { useId, useState } from "react";
import { ContextualFilters } from "@/components/analytics/contextual-filters";
import { useAnalyticsCollectionPosition } from "@/hooks/use-analytics";
import type {
  CollectionBounds,
  CollectionPositionSummary,
} from "@/lib/analytics/collection-position";
import { COLLECTION_AGE_RANGES, COLLECTION_STAGES } from "@/lib/analytics/documentary-collection";
import { formatInt, formatUSD } from "@/lib/format";
import { AnalyticsDataTable } from "./analytics-data-table";

const units = { obligations: "Obrigações", contracts: "Contratos", usdCents: "Valor em USD" };
type Unit = keyof typeof units;
const usd = (value: number) => formatUSD(value / 100, { maximumFractionDigits: 2 });
const dateLabel = (date: string) => date.split("-").reverse().join("/");
const formatValue = (value: number, unit: Unit) =>
  unit === "usdCents" ? usd(value) : formatInt(value);

export function CollectionPositionPanel({
  aging,
  data,
  bounds,
}: {
  aging: boolean;
  data: CollectionPositionSummary;
  bounds: CollectionBounds;
}) {
  const name = useId();
  const [unit, setUnit] = useState<Unit>("obligations");
  const [hidden, setHidden] = useState<string[]>([]);
  const filtered = useAnalyticsCollectionPosition(data.thresholdDays, data.referenceDate, bounds);
  const bounded = Boolean(bounds.from || bounds.to);
  const current = bounded ? filtered.data : data;
  const rows = aging
    ? current?.aging.bands.map((bucket, index) => ({
        ...bucket,
        label: COLLECTION_AGE_RANGES[index]!,
      }))
    : Object.entries(current?.funnel.stages ?? {}).map(([key, bucket]) => ({
        ...bucket,
        label: COLLECTION_STAGES[key as keyof typeof COLLECTION_STAGES],
      }));
  const visible = (rows ?? []).filter(({ label }) => !hidden.includes(label));
  const status = aging ? current?.aging.status : current?.funnel.status;
  const total = visible.reduce((sum, row) => sum + row[unit], 0);
  const max = Math.max(1, ...visible.map((row) => row[unit]));
  const range = [
    bounds.from ? `desde ${dateLabel(bounds.from)}` : null,
    bounds.to ? `até ${dateLabel(bounds.to)}` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Posição em {dateLabel(current?.referenceDate ?? data.referenceDate)}.
          {bounded && <> Vencimento {range}.</>}
        </p>
        <ContextualFilters label="Unidade e exibição" summary={units[unit]}>
          <fieldset className="space-y-1">
            <legend className="font-medium">Unidade</legend>
            {Object.entries(units).map(([value, label]) => (
              <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  name={name}
                  type="radio"
                  checked={unit === value}
                  onChange={() => setUnit(value as Unit)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset className="space-y-1">
            <legend className="font-medium">
              {aging ? "Faixas exibidas" : "Situações financeiras exibidas"}
            </legend>
            {(rows ?? []).map(({ label }) => (
              <label key={label} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!hidden.includes(label)}
                  onChange={({ target }) =>
                    setHidden((values) =>
                      target.checked
                        ? values.filter((value) => value !== label)
                        : [...values, label],
                    )
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            onClick={() => {
              setUnit("obligations");
              setHidden([]);
            }}
            className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Restaurar padrão
          </button>
        </ContextualFilters>
      </div>
      {bounded && filtered.isError ? (
        <p role="alert" className="text-sm text-muted-foreground">
          Falha ao carregar esse período.{" "}
          <button type="button" className="min-h-11 underline" onClick={() => filtered.refetch()}>
            Tentar novamente
          </button>
        </p>
      ) : bounded && filtered.isPending ? (
        <p role="status" className="py-3 text-sm text-muted-foreground">
          Calculando o recorte…
        </p>
      ) : !current || status === "unavailable" ? (
        <p className="py-3 text-sm text-muted-foreground">
          Sem cobertura suficiente nesse recorte.
        </p>
      ) : visible.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">
          Selecione ao menos uma {aging ? "faixa" : "situação"}.
        </p>
      ) : (
        <>
          <p className="text-sm font-medium tabular-nums" aria-live="polite">
            {formatValue(total, unit)}{" "}
            {unit === "usdCents" ? "" : units[unit].toLocaleLowerCase("pt-BR")}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              {status === "partial" ? "com conciliação parcial" : "no recorte exibido"}
            </span>
          </p>
          <ul
            aria-label={
              aging ? "Faixas de atraso reconciliadas" : "Etapas financeiras reconciliadas"
            }
            className="space-y-3"
          >
            {visible.map((row) => (
              <li key={row.label}>
                <div className="flex justify-between gap-2 text-xs tabular-nums">
                  <span>{row.label}</span>
                  <span className="font-semibold">{formatValue(row[unit], unit)}</span>
                </div>
                <div
                  className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-primary/80"
                    style={{ width: `${(row[unit] / max) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <AnalyticsDataTable
            table={{
              title: aging ? "Faixas de inadimplência" : "Funil de cobrança",
              scope: [
                "Posição em " + dateLabel(current.referenceDate),
                bounded ? "Vencimento " + range : "Todos os vencimentos",
                status === "partial" ? "Conciliação parcial" : "Obrigações reconciliadas",
              ],
              columns: [aging ? "Faixa" : "Etapa", units[unit]],
              rows: visible.map((row) => [
                row.label,
                unit === "usdCents" ? row[unit] / 100 : row[unit],
              ]),
            }}
          />
        </>
      )}
      {aging && current && (
        <p className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-2 text-xs">
          Saldo vencido recuperável no período
          <span className="font-semibold tabular-nums">
            {current.aging.recoverableStatus === "unavailable"
              ? "Indisponível"
              : usd(current.aging.recoverableUsdCents)}
            {current.aging.recoverableStatus === "partial" ? " · Parcial" : ""}
          </span>
        </p>
      )}
      <details className="border-t border-border text-xs leading-5 text-muted-foreground">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium text-foreground">
          Como é calculado
        </summary>
        <p className="pb-2">
          {aging
            ? "Cada contrato aparece na faixa de maior atraso. O saldo recuperável considera todo o período de vencimento, inclusive faixas ocultas no gráfico."
            : "Cada contrato usa sua situação prioritária no recorte. A ordem é inadimplente, atrasado, a vencer e quitado. Os valores em USD pertencem às obrigações da etapa. As obrigações encerradas ficam no histórico de recebimentos."}
        </p>
      </details>
    </div>
  );
}
