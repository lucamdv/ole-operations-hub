import { useId, useState } from "react";
import type { ReceiptForecastComparison } from "@/lib/analytics/receipt-forecast-store.server";
import { formatUSD } from "@/lib/format";

const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthLabel = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));
const dateLabel = (date: string) => date.split("-").reverse().join("/");
const money = (cents: number) => formatUSD(cents / 100, { maximumFractionDigits: 2 });

export function ReceiptComparisonPanel({
  rows,
  referenceDate,
}: {
  rows: readonly ReceiptForecastComparison[];
  referenceDate: string;
}) {
  const id = useId();
  const [selection, setSelection] = useState<string>();
  const month = selection ?? referenceDate.slice(0, 7);
  const row = rows.find((sample) => sample.month === month) ?? rows[0];
  if (!row) return null;
  const perspectives = [
    { name: "Expectativa inicial", value: row.initial, color: "bg-muted-foreground/45" },
    { name: "Previsão revisada", value: row.revised, color: "bg-primary/75" },
    { name: "Recebimentos realizados", value: row.realized, color: "bg-success/80" },
  ];
  const max = Math.max(1, ...perspectives.map(({ value }) => value?.usdCents ?? 0));
  return (
    <section aria-labelledby={id} className="mb-5 space-y-3 border-b border-border pb-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h3 id={id} className="text-sm font-semibold">
          Comparação mensal em USD
        </h3>
        <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          Mês de referência
          <select
            value={row.month}
            onChange={(event) => setSelection(event.target.value)}
            className="min-h-11 max-w-full rounded-lg border border-border bg-surface px-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {rows.map(({ month: value }) => (
              <option key={value} value={value}>
                {monthLabel(value)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <dl className="grid grid-cols-3 gap-x-2 sm:gap-x-5">
        {perspectives.map(({ name, value, color }) => (
          <div key={name} className="grid min-w-0 grid-rows-[auto_1fr_auto]">
            <dt className="flex min-h-10 items-end text-xs font-medium text-muted-foreground">
              {name}
            </dt>
            <div
              className="mb-2 mt-3 flex h-14 items-end border-b border-border sm:h-20"
              aria-hidden="true"
            >
              {value && value.usdCents > 0 && (
                <span
                  className={`ml-1 block w-7 rounded-t sm:w-12 ${color}`}
                  style={{ height: `${(100 * value.usdCents) / max}%` }}
                />
              )}
            </div>
            <dd className="min-h-12 break-words text-sm font-semibold tabular-nums sm:text-base">
              {value ? money(value.usdCents) : "—"}
              {value?.status === "partial" && (
                <span className="block text-xs font-normal text-muted-foreground">Parcial</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-5 text-muted-foreground">
        {row.initial
          ? `Expectativa registrada em ${dateLabel(row.initial.asOf)}.`
          : "Sem expectativa registrada para o mês."}
        {row.revised && ` Revisão em ${dateLabel(row.revised.asOf)}.`}
        {row.initial &&
          row.revised &&
          row.initial.thresholdDays !== row.revised.thresholdDays &&
          ` O limite de inadimplência mudou de ${row.initial.thresholdDays} para ${row.revised.thresholdDays} dias.`}
      </p>
      <p className="text-xs leading-5 text-muted-foreground">
        A previsão considera valores a receber na data da revisão. O realizado usa as quitações
        confirmadas no mês.
      </p>
    </section>
  );
}
