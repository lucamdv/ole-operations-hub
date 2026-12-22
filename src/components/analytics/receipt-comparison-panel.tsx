import { useId, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ReceiptForecastComparison } from "@/lib/analytics/receipt-forecast-store.server";
import { formatInt } from "@/lib/format";
import { AnalyticsDataTable } from "./analytics-data-table";
import { analyticsDate as dateLabel, analyticsUsd, forecastCaptureLabel } from "./analytics-format";

const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const compactMoney = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const monthLabel = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));
const money = (cents: number) => analyticsUsd(cents / 100);
const signedMoney = (cents: number) => (cents > 0 ? `+${money(cents)}` : money(cents));
const captureDay = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Fortaleza",
});

function ReceiptCurve({
  row,
  referenceDate,
}: {
  row: ReceiptForecastComparison;
  referenceDate: string;
}) {
  const lines = [
    {
      key: "initialUsdCents",
      label: "Expectativa inicial",
      color: "var(--muted-foreground)",
      dash: "2 4",
    },
    { key: "revisedUsdCents", label: "Previsão revisada", color: "var(--primary)", dash: "7 4" },
    {
      key: "realizedUsdCents",
      label: row.cohort ? "Realizado da população prevista" : "Caixa confirmado",
      color: "var(--chart-2)",
      dash: "",
    },
  ].filter(({ key }) => row.curve.some((point) => point[key as keyof typeof point] !== null));
  if (!lines.length) {
    return <p className="analytics-empty text-xs text-muted-foreground">Sem série diária confirmada para este mês.</p>;
  }
  const tickDates = row.curve
    .filter(({ date }, index) => index % 5 === 0 || date === row.curve.at(-1)?.date)
    .map(({ date }) => date);
  return (
    <figure className="min-w-0 space-y-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-1">
        <h4 className="text-sm font-medium">Recebimentos acumulados em USD</h4>
        {referenceDate.startsWith(row.month) && (
          <span className="text-xs text-muted-foreground">Corte em {dateLabel(referenceDate)}</span>
        )}
      </figcaption>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {lines.map(({ key, label, color, dash }) => (
          <li key={key} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="block w-5 border-t-2"
              style={{
                borderColor: color,
                borderTopStyle: dash === "2 4" ? "dotted" : dash ? "dashed" : "solid",
              }}
            />
            {label}
          </li>
        ))}
      </ul>
      <div className="analytics-forecast-plot h-48 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart
            data={row.curve}
            margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
            accessibilityLayer
          >
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="date"
              ticks={tickDates}
              tickFormatter={(date: string) => date.slice(-2)}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              width={54}
              tickFormatter={(value: number) => compactMoney.format(value / 100)}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              allowDecimals={false}
              tickCount={4}
            />
            <Tooltip
              formatter={(value) => (typeof value === "number" ? money(value) : "—")}
              labelFormatter={(date) => (typeof date === "string" ? dateLabel(date) : "")}
              contentStyle={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
                borderRadius: 8,
              }}
            />
            {referenceDate.startsWith(row.month) && (
              <ReferenceLine
                x={referenceDate}
                stroke="var(--muted-foreground)"
                strokeDasharray="2 5"
              />
            )}
            {lines.map(({ key, label, color, dash }) => (
              <Line
                key={key}
                name={label}
                dataKey={key}
                type="stepAfter"
                stroke={color}
                strokeWidth={2}
                strokeDasharray={dash || undefined}
                  dot={row.curve.filter((point) => point[key as keyof typeof point] !== null).length === 1}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs">
        <summary className="min-h-11 cursor-pointer py-3 font-medium text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring">
          Valores acumulados por dia
        </summary>
        <div className="max-h-64 overflow-auto">
          <table className="w-full table-fixed text-right tabular-nums">
            <thead className="sticky top-0 border-b border-border bg-surface text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 text-left font-medium">
                  Dia
                </th>
                {lines.map(({ key, label }) => (
                  <th key={key} scope="col" className="px-1 py-2 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {row.curve.map((point) => (
                <tr key={point.date} className="border-b border-border">
                  <th scope="row" className="py-2 text-left font-medium">
                    {dateLabel(point.date).slice(0, 5)}
                  </th>
                  {lines.map(({ key }) => {
                    const value = point[key as keyof typeof point];
                    return (
                      <td key={key} className="px-1 py-2 [overflow-wrap:anywhere]">
                        {typeof value === "number" ? money(value) : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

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
  if (!row) return <p className="analytics-empty text-xs text-muted-foreground">Sem valores mensais para comparar.</p>;
  const { cohort, initial, revised, remaining, realized } = row;
  const cutoffChanged = initial && remaining && initial.thresholdDays !== remaining.thresholdDays;
  const metrics = [
    { label: "Expectativa inicial", value: initial },
    { label: "Fechamento projetado", value: revised, projected: true },
    {
      label: row.remainingInCohort ? "Restante da população prevista" : "Saldo esperado do mês",
      value: remaining,
    },
    {
      label: "Realizado da população prevista",
      value:
        cohort?.realizedUsdCents == null
          ? null
          : { usdCents: cohort.realizedUsdCents, status: cohort.status },
    },
  ];
  const breakdown = [
    { label: "Caixa confirmado do mês", value: realized?.usdCents },
    { label: "Novos contratos", value: cohort?.newContractUsdCents },
    { label: "Recuperações anteriores", value: cohort?.recoveryUsdCents },
    { label: "Perda de elegibilidade", value: cohort?.lostEligibilityUsdCents },
  ];
  const outsideForecast = [
    { label: "Novos contratos", value: cohort?.newContractUsdCents },
    { label: "Recuperações fora da previsão", value: cohort?.unplannedRecoveryUsdCents },
    { label: "Demais recebimentos fora da previsão", value: cohort?.otherReceiptsUsdCents },
  ];
  const cohortCash = cohort?.realizedUsdCents;
  const confirmedCash = realized?.usdCents;
  const showBridge = confirmedCash != null && cohortCash != null && confirmedCash !== cohortCash;
  const bridgeReconciles = showBridge && outsideForecast.every(({ value }) => value != null) &&
    cohortCash + outsideForecast.reduce((sum, { value }) => sum + (value ?? 0), 0) === confirmedCash;
  const deviations = [
    {
      label: "Realizado até o corte vs. expectativa datada",
      value: cohort?.toDateDeviationUsdCents,
    },
    {
      label: "Fechamento projetado vs. expectativa inicial",
      value: cohort?.closureDeviationUsdCents,
    },
    {
      label: "Fechamento realizado vs. expectativa inicial",
      value: cohort?.finalDeviationUsdCents,
    },
  ].filter(({ value }) => value != null);
  return (
    <section aria-labelledby={id} className="analytics-forecast mb-3 grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id={id} className="text-sm font-semibold">
          Comparação mensal em USD
        </h3>
        <label className="flex max-w-full flex-wrap items-center gap-2 text-xs text-muted-foreground">
          Mês de referência
          <select
            value={row.month}
            onChange={(event) => setSelection(event.target.value)}
            className="analytics-glass analytics-filter-trigger min-h-11 max-w-full rounded-lg border border-border bg-surface px-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {rows.map(({ month: value }) => (
              <option key={value} value={value}>
                {monthLabel(value)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <dl className="analytics-forecast-metrics grid grid-cols-2 gap-2 md:grid-cols-4">
        {metrics.map(({ label, value, projected }) => (
          <div
            key={label}
            data-projected={projected || undefined}
            className="flex min-w-0 flex-col justify-between gap-1 rounded-lg bg-surface-2 px-2 py-2"
          >
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-base">
              {value ? money(value.usdCents) : "—"}
              {value?.status === "partial" && (
                <span className="block text-xs font-normal text-muted-foreground">Cobertura parcial</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-5 text-muted-foreground">
        {initial ? `${forecastCaptureLabel(initial)}.` : row.closingGap
          ? "Sem posição certificada no fechamento do mês anterior."
          : "Sem expectativa registrada para o mês."}
        {row.referenceCapture && ` ${forecastCaptureLabel(row.referenceCapture)} disponível como referência.`}
        {initial?.captureBasis === "estimated_close" && (
          <> A expectativa inclui {money(initial.usdCents - initial.estimatedUsdCents)} em cobranças emitidas e {money(initial.estimatedUsdCents)} em renovações estimadas.</>
        )}
        {initial?.capturedAt && (
          <> Registro em <time dateTime={initial.capturedAt}>{captureDay.format(new Date(initial.capturedAt))}</time>.</>
        )}
        {revised && ` Revisão de ${dateLabel(revised.asOf)}.`}
        {initial && !cohort && " A previsão inicial foi registrada como total agregado. A comparação por parcela exige a relação original."}
        {cutoffChanged &&
          ` O prazo de inadimplência passou de ${initial.thresholdDays} para ${remaining.thresholdDays} dias. A revisão da população prevista requer o mesmo prazo.`}
        {cohort?.unresolvedCount
          ? ` Vínculo ou situação em revisão em ${formatInt(cohort.unresolvedCount)} de ${formatInt(cohort.populationCount)} obrigações previstas.`
          : ""}
      </p>
      {showBridge && (
        <dl className="analytics-forecast-bridge" aria-label="Composição do caixa confirmado">
          <div><dt>Caixa confirmado do mês</dt><dd>{money(confirmedCash)}</dd></div>
          <div><dt>Realizado das parcelas previstas</dt><dd>{money(cohortCash)}</dd></div>
          {bridgeReconciles ? outsideForecast.filter(({ value }) => value !== 0).map(({ label, value }) => (
            <div key={label}><dt>{label}</dt><dd>{money(value!)}</dd></div>
          )) : (
            <div><dt>Diferença entre os recortes</dt><dd>{money(confirmedCash - cohortCash)}</dd></div>
          )}
          {realized?.status === "partial" && <div><dt>Cobertura</dt><dd>Parcial</dd></div>}
        </dl>
      )}
      <ReceiptCurve row={row} referenceDate={referenceDate} />
      <AnalyticsDataTable
        table={{
          title: "Recebimentos no mês",
          scope: [monthLabel(row.month), "Corte em " + dateLabel(referenceDate)],
          columns: ["Indicador", "Valor (USD)", "Qualidade"],
          rows: [
            ...metrics.map(({ label, value }): (string | number | null)[] => [
              label,
              value ? value.usdCents / 100 : null,
              value?.status === "partial" ? "Parcial" : value ? "Completo" : "Indisponível",
            ]),
            ...breakdown.map(({ label, value }): (string | number | null)[] => [
              label,
              value == null ? null : value / 100,
              value == null
                ? "Indisponível"
                : cohort?.status === "partial"
                  ? "Parcial"
                  : "Completo",
            ]),
          ],
        }}
      />
      {row.curve.length > 0 && (
        <AnalyticsDataTable
          table={{
            title: "Recebimentos acumulados",
            scope: [monthLabel(row.month), "Corte em " + dateLabel(referenceDate)],
            columns: [
              "Dia",
              "Expectativa inicial (USD)",
              "Previsão revisada (USD)",
              row.cohort ? "Realizado da população prevista (USD)" : "Caixa confirmado (USD)",
            ],
            rows: row.curve.map(({ date, initialUsdCents, revisedUsdCents, realizedUsdCents }) => [
              date,
              ...[initialUsdCents, revisedUsdCents, realizedUsdCents].map((value) =>
                value === null ? null : value / 100,
              ),
            ]),
          }}
        />
      )}
      <details className="analytics-forecast-details text-xs">
        <summary className="min-h-11 cursor-pointer py-3 font-medium">Composição e desvios</summary>
        <div className="space-y-3">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs md:grid-cols-4">
            {breakdown.map(({ label, value }) => (
              <div key={label} className="min-w-0">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="mt-1 font-semibold tabular-nums [overflow-wrap:anywhere]">
                  {value == null ? "—" : money(value)}
                </dd>
              </div>
            ))}
          </dl>
          {deviations.length > 0 && (
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
              {deviations.map(({ label, value }) => (
                <div key={label} className="flex flex-wrap items-baseline gap-x-2">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-semibold tabular-nums">{signedMoney(value!)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </details>
      <details className="analytics-forecast-details text-xs leading-5 text-muted-foreground">
        <summary className="min-h-11 cursor-pointer py-3 font-medium focus-visible:ring-2 focus-visible:ring-ring">
          Como a comparação é feita
        </summary>
        <div>
          <p>
            A projeção soma os pagamentos recebidos e as parcelas que ainda podem ser cobradas
            entre as previstas no início do mês. O gráfico usa a data confirmada do pagamento e o
            vencimento das parcelas em aberto.
          </p>
          {cohort && (
            <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
              {cohort.initialUndatedUsdCents > 0 && (
                <li>Expectativa sem data para a curva · {money(cohort.initialUndatedUsdCents)}</li>
              )}
              {!!cohort.revisedUndatedUsdCents && (
                <li>Revisão sem data para a curva · {money(cohort.revisedUndatedUsdCents)}</li>
              )}
              {!!cohort.unplannedRecoveryUsdCents && (
                <li>Recuperações fora da população prevista · {money(cohort.unplannedRecoveryUsdCents)}</li>
              )}
              {!!cohort.movedUsdCents && (
                <li>Parcelas previstas transferidas para outro mês · {money(cohort.movedUsdCents)}</li>
              )}
              {!!cohort.otherReceiptsUsdCents && (
                <li>Demais recebimentos fora da previsão · {money(cohort.otherReceiptsUsdCents)}</li>
              )}
            </ul>
          )}
        </div>
      </details>
    </section>
  );
}
