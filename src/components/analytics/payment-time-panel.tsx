import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { derivePaymentTime } from "../../lib/analytics/payment-time.ts";
import { AnalyticsDataTable } from "./analytics-data-table.tsx";

type PaymentTimeSummary = ReturnType<typeof derivePaymentTime>;
type Month = PaymentTimeSummary["months"][number];

const days = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const axisDays = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const count = new Intl.NumberFormat("pt-BR");
const percent = (value: number | null) => value === null ? "—" : days.format(value) + "%";
const duration = (value: number | null) => value === null ? "—" : days.format(value) + " dias";
const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function monthLabel(month: string, compact = false) {
  const [year, position] = month.split("-");
  const name = months[Number(position) - 1];
  if (!year || !name) return month;
  return compact ? name + "/" + year.slice(-2) : name + " de " + year;
}

function PeriodDetails({ row }: { row: Month }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs tabular-nums">
      <div><dt className="text-muted-foreground">Média</dt><dd>{duration(row.meanDays)}</dd></div>
      <div><dt className="text-muted-foreground">Mediana</dt><dd>{duration(row.medianDays)}</dd></div>
      <div><dt className="text-muted-foreground">Analisados</dt><dd>{count.format(row.analyzed)}</dd></div>
      <div><dt className="text-muted-foreground">Excluídos</dt><dd>{count.format(row.excluded)}</dd></div>
    </dl>
  );
}

function PaymentTimeTrend({ rows }: { rows: Month[] }) {
  const first = rows.findIndex(({ meanDays }) => meanDays !== null);
  if (first < 0) return null;
  const last = rows.findLastIndex(({ meanDays }) => meanDays !== null);
  const plot = rows.slice(first, last + 1);
  const points = plot.filter(({ meanDays }) => meanDays !== null).length;

  return (
    <section aria-label="Evolução mensal do TMP" className="border-t border-border pt-3">
      <h3 className="text-xs font-semibold">Evolução mensal do TMP</h3>
      {points === 1 ? (
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
          <span className="text-muted-foreground">Um mês com pagamentos analisados</span>
          <span className="font-medium tabular-nums">
            {monthLabel(plot[0].month)} · {duration(plot[0].meanDays)}
          </span>
        </div>
      ) : (
        <div className={points < 4 ? "mt-2 h-36 min-w-0" : "mt-2 h-44 min-w-0 sm:h-48"}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart
              accessibilityLayer
              data={plot}
              title="Evolução mensal do tempo médio para pagamento, em dias"
              margin={{ top: 8, right: 15, bottom: 0, left: 1 }}
            >
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="month"
                tickFormatter={(month: string) => monthLabel(month, true)}
                tickLine={false}
                axisLine={false}
                tickMargin={7}
                minTickGap={18}
                stroke="var(--muted-foreground)"
                fontSize={10}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={[0, "auto"]}
                tickFormatter={(value: number) => axisDays.format(value)}
                tickLine={false}
                axisLine={false}
                tickCount={4}
                width={42}
                stroke="var(--muted-foreground)"
                fontSize={10}
              />
              <Tooltip
                isAnimationActive={false}
                cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
                content={({ active, label }) => {
                  const row = active ? plot.find(({ month }) => month === label) : undefined;
                  if (!row) return null;
                  return (
                    <div className="min-w-36 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-sm">
                      <p className="mb-1.5 text-xs font-semibold">{monthLabel(row.month)}</p>
                      <PeriodDetails row={row} />
                    </div>
                  );
                }}
              />
              <Line
                name="TMP"
                type="linear"
                dataKey="meanDays"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={points <= 16 || points < plot.length ? { r: 3, fill: "var(--surface)", strokeWidth: 2 } : false}
                activeDot={{ r: 4 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

export function PaymentTimePanel({ data, scope }: { data: PaymentTimeSummary; scope: string[] }) {
  const { summary, deltaDays, months, undatedExcluded, unclassifiedExcluded } = data;
  const change = deltaDays === null ? null : Math.round(Math.abs(deltaDays) * 10) / 10;
  const unchanged = change === 0;
  const improved = deltaDays !== null && deltaDays < 0;
  const partial = summary.excluded > 0 || undatedExcluded > 0 || unclassifiedExcluded > 0;
  const extra = [
    ["Mediana", duration(summary.medianDays)],
    ["No mesmo dia", percent(summary.sameDayPercent)],
    ["Analisados", count.format(summary.analyzed)],
    [partial && summary.analyzed > 0 ? "Cobertura parcial" : "Cobertura", percent(summary.coveragePercent)],
    ["Excluídos", count.format(summary.excluded)],
  ];

  return (
    <div data-payment-time-panel className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="tabular-nums leading-none" aria-live="polite">
          <span className="sr-only">Tempo médio para pagamento </span>
          <strong className="text-4xl font-semibold tracking-tight" data-payment-time-mean>
            {summary.meanDays === null ? "—" : days.format(summary.meanDays)}
          </strong>
          {summary.meanDays !== null && <span className="ml-1.5 text-sm text-muted-foreground">dias</span>}
        </p>
        {change !== null && (
          <p className={"text-xs font-medium tabular-nums " + (
            unchanged ? "text-muted-foreground" : improved ? "text-success" : "text-destructive"
          )}>
            {unchanged ? "Estável em relação ao período anterior" : (
              <>
                <span aria-hidden="true">{improved ? "↓" : "↑"} </span>
                {duration(change)} {improved ? "abaixo" : "acima"} do período anterior
              </>
            )}
          </p>
        )}
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs tabular-nums">
        {extra.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {summary.meanDays === null && (
        <p className="border-t border-border pt-3 text-xs text-muted-foreground">
          {partial
            ? "Sem datas suficientes para calcular o TMP neste recorte."
            : "Sem pagamentos quitados neste recorte."}
        </p>
      )}
      {summary.negative > 0 && (
        <p className="text-xs text-muted-foreground">
          <strong className="font-medium text-foreground">Inconsistência de datas</strong>
          {" · "}{count.format(summary.negative)} {summary.negative === 1 ? "quitação anterior" : "quitações anteriores"} à emissão.
        </p>
      )}
      {unclassifiedExcluded > summary.unclassified && (
        <p className="text-xs text-muted-foreground">
          {count.format(unclassifiedExcluded)} {unclassifiedExcluded === 1 ? "exclusão sem perspectiva atribuída" : "exclusões sem perspectiva atribuída"}.
        </p>
      )}
      {undatedExcluded > 0 && (
        <p className="text-xs text-muted-foreground">
          {count.format(undatedExcluded)} {undatedExcluded === 1 ? "registro" : "registros"} sem competência de quitação.
        </p>
      )}
      <PaymentTimeTrend rows={months} />
      {months.length > 0 && (
        <details className="border-t border-border text-xs">
          <summary className="min-h-11 cursor-pointer py-3 font-medium">Detalhar por mês</summary>
          <ul aria-label="Indicadores por competência de quitação" className="mb-2 divide-y divide-border rounded-lg border border-border">
            {months.map((row) => (
              <li key={row.month} className="space-y-2 px-3 py-2.5">
                <h4 className="font-semibold">{monthLabel(row.month)}</h4>
                <PeriodDetails row={row} />
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="border-t border-border text-xs leading-5 text-muted-foreground">
        <summary className="min-h-11 cursor-pointer py-3 font-medium text-foreground">Como é calculado</summary>
        <div className="space-y-2 pb-2">
          <p>O TMP é a média dos intervalos entre a emissão comprovada e a quitação efetiva, em dias fracionários. Cada pagamento reconciliado tem o mesmo peso. A mediana é o ponto central dos intervalos.</p>
          <p>A aquisição usa a emissão original da contratação e sua primeira quitação. A recorrência usa a emissão da obrigação seguinte e a quitação correspondente. Em correções com transferência comprovada, o cálculo usa as datas de origem.</p>
          <p>A competência e a regra de mesmo dia usam o fuso de Fortaleza. Datas ausentes, inválidas ou em ordem invertida ficam fora da média. A cobertura informa a proporção de pagamentos analisados entre os reconhecidos no recorte.</p>
        </div>
      </details>
      <AnalyticsDataTable table={{
        title: "Resumo do tempo médio para pagamento",
        scope,
        columns: ["Medida", "Valor"],
        rows: [
          ["TMP (dias)", summary.meanDays],
          ["Mediana (dias)", summary.medianDays],
          ["Pagamentos no mesmo dia (%)", summary.sameDayPercent],
          ["Pagamentos analisados", summary.analyzed],
          ["Cobertura (%)", summary.coveragePercent],
          ["Pagamentos excluídos", summary.excluded],
          ["Datas ausentes ou inválidas", summary.missingEvidence],
          ["Quitações anteriores à emissão", summary.negative],
          ["Pagamentos indeterminados na conciliação", summary.unverified],
          ["Pagamentos excluídos sem perspectiva atribuída", unclassifiedExcluded],
          ["Sem competência de quitação", undatedExcluded],
          ...(deltaDays === null ? [] : [["Diferença em relação ao período anterior (dias)", deltaDays]]),
        ],
      }} />
      <AnalyticsDataTable table={{
        title: "Tempo médio para pagamento por competência",
        scope,
        columns: ["Competência", "TMP (dias)", "Mediana (dias)", "Mesmo dia (%)", "Analisados", "Cobertura (%)", "Excluídos"],
        rows: months.map((row) => [
          row.month, row.meanDays, row.medianDays, row.sameDayPercent, row.analyzed, row.coveragePercent, row.excluded,
        ]),
      }} />
    </div>
  );
}
