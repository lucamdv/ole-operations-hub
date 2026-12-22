import { useId, useState } from "react";
import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import { coverageMatrix, type Frequency, type PaidCoverage } from "@/lib/analytics/paid-coverage";
import { formatInt, formatUSD } from "@/lib/format";
import { AnalyticsDataTable } from "./analytics-data-table";

type Payments = NonNullable<NonNullable<AnalyticsAggregates["financialEvidence"]>["insuredPayments"]>;

const hint = "text-xs leading-5 text-muted-foreground";
const number = "font-semibold tabular-nums text-foreground";
const asMonth = (month: string) => month.split("-").reverse().join("/");
const preciseUsd = (value: number) => formatUSD(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value: number, one: string, many: string) => `${formatInt(value)} ${value === 1 ? one : many}`;
const periodLabel = (cents: number) => formatUSD(cents / 100);

export function InsuredLtvContent({ ltv }: Pick<Payments, "ltv">) {
  const [view, setView] = useState<"bands" | "monthly">("bands");
  const [accumulated, setAccumulated] = useState(true);
  const [comparisonMonth, setComparisonMonth] = useState("");
  const evolutionControl = useId();
  const monthControl = useId();
  if (!ltv.insuredCount) return <p className={hint}>Nenhum pagamento atribuível a um segurado neste recorte.</p>;
  const value = ltv.totalUsdCents / 100;
  const average = value / ltv.insuredCount;
  const latest = ltv.monthly.at(-1);
  const compareWith = ltv.monthly.find(row => row.month === comparisonMonth);
  const largestBand = Math.max(1, ...ltv.bands.map(band => band.insuredCount));
  const monthValue = (month: Payments["ltv"]["monthly"][number]) => accumulated ? month.accumulatedUsdCents : month.usdCents;
  const largestMonth = Math.max(1, ...ltv.monthly.map(monthValue));
  const bands = ltv.bands.map(band => ({
    ...band,
    label: band.upperCents === null
      ? `${periodLabel(band.lowerCents)} ou mais`
      : band.lowerCents === 0
        ? `Menos de ${periodLabel(band.upperCents)}`
        : `${periodLabel(band.lowerCents)} a menos de ${periodLabel(band.upperCents)}`,
  }));
  return (
    <div className="space-y-3">
      <div>
        <p className={hint}>LTV acumulado</p>
        <p className="text-2xl font-semibold tabular-nums">{preciseUsd(value)}</p>
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 border-y border-border/70 py-2 text-xs">
        <div><dt className={hint}>Segurados com pagamento</dt><dd className={number}>{formatInt(ltv.insuredCount)}</dd></div>
        <div><dt className={hint}>Média por segurado</dt><dd className={number}>{preciseUsd(average)}</dd></div>
        <div><dt className={hint}>Pagamentos conciliados</dt><dd className={number}>{formatInt(ltv.paymentCount)}</dd></div>
      </dl>
      {(ltv.unattributedPaymentCount > 0 || ltv.paymentIssues > 0) && (
        <p className={hint}>Cobertura parcial · {count(ltv.unattributedPaymentCount, "pagamento", "pagamentos")} sem identidade e {count(ltv.paymentIssues, "pendência", "pendências")} de conciliação.</p>
      )}
      {ltv.unallocatedPaymentCount > 0 && (
        <p className={hint}>{count(ltv.unallocatedPaymentCount, "pagamento", "pagamentos")} sem mês confirmado no histórico de cobrança.</p>
      )}
      <div className="flex flex-wrap items-center gap-1" aria-label="Perspectiva do LTV">
        {([{ value: "bands", label: "Faixas de LTV" }, { value: "monthly", label: "Evolução mensal" }] as const).map(item => (
          <button key={item.value} type="button" aria-pressed={view === item.value}
            onClick={() => setView(item.value)}
            className="min-h-9 rounded-md px-2.5 text-xs font-medium text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted aria-pressed:text-foreground">
            {item.label}
          </button>
        ))}
      </div>
      {view === "bands" ? (
        <ul aria-label="Distribuição de segurados por faixa de LTV" className="space-y-2 text-xs">
          {bands.map(band => (
            <li key={band.lowerCents} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1">
              <span>{band.label}</span>
              <strong className={number}>{formatInt(band.insuredCount)}</strong>
              <div className="col-span-2 h-1.5 rounded bg-muted" aria-hidden="true">
                <div className="h-full rounded bg-info" style={{ width: `${band.insuredCount / largestBand * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : latest ? (
        <div className="space-y-2.5">
          <p className={hint}>A série exibe pagamentos com mês confirmado.</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium" htmlFor={evolutionControl}>Exibir</label>
            <select id={evolutionControl} value={accumulated ? "accumulated" : "monthly"} onChange={event => setAccumulated(event.target.value === "accumulated")}
              className="min-h-9 max-w-full rounded-md border border-border bg-background px-2 text-xs focus-visible:ring-2 focus-visible:ring-ring">
              <option value="accumulated">Acumulado com data</option>
              <option value="monthly">Recebido no mês</option>
            </select>
          </div>
          <ul aria-label="Evolução do LTV por competência" className="max-h-52 space-y-2 overflow-y-auto pr-1 text-xs">
            {ltv.monthly.map(item => (
              <li key={item.month} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
                <time dateTime={item.month}>{asMonth(item.month)}</time>
                <div className="h-1.5 rounded bg-muted" aria-hidden="true">
                  <div className="h-full rounded bg-info" style={{ width: `${monthValue(item) / largestMonth * 100}%` }} />
                </div>
                <strong className={number}>{preciseUsd(monthValue(item) / 100)}</strong>
              </li>
            ))}
          </ul>
          {ltv.monthly.length > 1 && (
            <div className="space-y-1.5 border-t border-border pt-2">
              <label className="block text-xs font-medium" htmlFor={monthControl}>Comparar recebimentos de {asMonth(latest.month)} com</label>
              <select id={monthControl} value={compareWith?.month ?? ""} onChange={event => setComparisonMonth(event.target.value)}
                className="min-h-9 max-w-full rounded-md border border-border bg-background px-2 text-xs focus-visible:ring-2 focus-visible:ring-ring">
                <option value="">Escolha um mês de referência</option>
                {ltv.monthly.filter(row => row.month !== latest.month).map(row => <option key={row.month} value={row.month}>{asMonth(row.month)}</option>)}
              </select>
              {compareWith && <p className={hint} aria-live="polite">{preciseUsd(latest.usdCents / 100)} contra {preciseUsd(compareWith.usdCents / 100)}. Diferença de {preciseUsd((latest.usdCents - compareWith.usdCents) / 100)}.</p>}
            </div>
          )}
        </div>
      ) : <p className={hint}>Nenhum pagamento tem mês confirmado neste recorte.</p>}
      <AnalyticsDataTable table={{
        title: "LTV em USD", scope: ["Prêmio bruto pago acumulado", "Histórico disponível"],
        columns: ["Indicador", "Valor"],
        rows: [["Total (USD)", value], ["Segurados", ltv.insuredCount], ["Média (USD)", average], ["Pagamentos atribuídos", ltv.paymentCount]],
      }} />
      {view === "bands" ? (
        <AnalyticsDataTable table={{ title: "Faixas de LTV", scope: ["Acumulado em USD"], columns: ["Faixa", "Segurados", "Total USD"], rows: bands.map(band => [band.label, band.insuredCount, band.usdCents / 100]) }} />
      ) : (
        <AnalyticsDataTable table={{
          title: "LTV por mês de referência",
          scope: ["Somente competências comprovadas", ...(compareWith && latest ? [`${asMonth(latest.month)} comparado com ${asMonth(compareWith.month)}`] : [])],
          columns: ["Mês de referência", "Prêmio bruto pago USD", "Acumulado USD", "Pagamentos"],
          rows: ltv.monthly.map(row => [asMonth(row.month), row.usdCents / 100, row.accumulatedUsdCents / 100, row.paymentCount]),
        }} />
      )}
    </div>
  );
}

export function InsuredRiskContent({ risk, referenceDate }: {
  risk: NonNullable<AnalyticsAggregates["insuredRisk"]>;
  referenceDate: string;
}) {
  const rows = [["Regulares", risk.regular, "bg-info"], ["Em atraso", risk.late, "bg-amber-500"], ["Em pré-suspensão", risk.preSuspension, "bg-destructive"]] as const;
  const total = rows.reduce((sum, [, value]) => sum + value, 0);
  const formatter = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
  const dateLabel = referenceDate.split("-").reverse().join("/");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <p className="text-xs font-medium">Posição atual em {dateLabel}</p>
        <p className={hint}>{count(total, "segurado com vínculo ativo", "segurados com vínculo ativo")}</p>
      </div>
      {total > 0 && <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-muted">
        {rows.map(([label, value, color]) => <div key={label} className={color} style={{ width: `${value / total * 100}%` }} />)}
      </div>}
      <dl className="divide-y divide-border/70">
        {rows.map(([label, value, color]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-xs">
            <dt className="flex items-center gap-2"><span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${color}`} />{label}</dt>
            <dd className={number}>{formatInt(value)}{total > 0 && <span className="ml-2 font-normal text-muted-foreground">{formatter.format(value / total)}</span>}</dd>
          </div>
        ))}
      </dl>
      {risk.policiesWithoutIdentity > 0 && <p className={hint}>A contagem exclui {count(risk.policiesWithoutIdentity, "apólice ativa", "apólices ativas")} sem identidade válida.</p>}
      <div className="border-t border-border pt-2">
        <p className="text-xs font-medium">Retenção e churn no histórico</p>
        <p className={hint}>Série indisponível até comprovar o início, o encerramento da última apólice ativa e eventuais recuperações do vínculo.</p>
      </div>
      <AnalyticsDataTable table={{ title: "Risco de perda do vínculo", scope: ["Segurados distintos com apólice ativa", `Posição em ${dateLabel}`], columns: ["Situação", "Segurados", "Participação (%)"], rows: rows.map(([label, value]) => [label, value, total > 0 ? value / total * 100 : null]) }} />
    </div>
  );
}

const frequencies = { all: "Todas", monthly: "Mensal", annual: "Anual" } as const;

export function InsuredCohortsContent({ coverage, from, to }: {
  coverage: PaidCoverage; from: string | null; to: string | null;
}) {
  const [frequency, setFrequency] = useState<Frequency | "all">("all");
  const [display, setDisplay] = useState<"absolute" | "percent">("absolute");
  const offsets = Array.from({ length: 12 }, (_, i) => `M${i}`);
  const rows = coverageMatrix(coverage, frequency, from, to);
  const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Periodicidade inicial" className="flex flex-wrap items-center gap-1 text-xs">
          <span className="mr-1 text-muted-foreground">Periodicidade</span>
          {(["all", "monthly", "annual"] as const).map(key => (
            <button key={key} type="button" aria-pressed={frequency === key}
              className="min-h-10 rounded-md px-3 font-medium hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => setFrequency(key)}>{frequencies[key]}</button>
          ))}
        </div>
        <div role="group" aria-label="Exibição da coorte" className="flex flex-wrap items-center gap-1 text-xs">
          {(["absolute", "percent"] as const).map(key => (
            <button key={key} type="button" aria-pressed={display === key}
              className="min-h-10 rounded-md px-3 font-medium hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => setDisplay(key)}>{key === "absolute" ? "Valor absoluto" : "Percentual"}</button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <div role="region" aria-label="Retenção por cobertura paga" tabIndex={0} className="relative min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-md border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <table className="w-full border-separate border-spacing-0 whitespace-nowrap text-xs tabular-nums">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="sticky left-0 bg-muted px-2 py-2 text-left">Coorte</th>
                <th scope="col" className="px-2 py-2 text-right">Contratos</th>
                {offsets.map(label => <th key={label} scope="col" className="min-w-12 px-2 py-2 text-center">{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ month, contracts, cells }) => (
                <tr key={month}>
                  <th scope="row" className="sticky left-0 border-t border-border bg-background px-2 py-2 text-left font-medium"><time dateTime={month}>{asMonth(month)}</time></th>
                  <td className="border-t border-border px-2 py-2 text-right font-medium">{formatInt(contracts)}</td>
                  {cells.map((cell, offset) => (
                    <td key={offset} className="border-t border-border px-2 py-2 text-center text-muted-foreground"
                      aria-label={cell ? undefined : "Futuro"}>
                      {cell?.uncertain ? (
                        <span title={`${cell.uncertain} com evidência incompleta`}>Pendente</span>
                      ) : cell && (
                        <span title={`${formatInt(cell.paid)} de ${formatInt(cell.eligible)} contratos elegíveis`}
                          className={cell.paid ? "inline-block rounded bg-primary/10 px-1.5 py-0.5 font-medium text-foreground" : undefined}>
                          {display === "absolute" ? formatInt(cell.paid) : percent.format(cell.percent!) + "%"}
                          <span className="sr-only"> de {formatInt(cell.eligible)} contratos elegíveis</span>
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className={hint}>Nenhuma contratação com cobertura inicial paga neste recorte.</p>}
      <p className={hint}>M0 é o início da primeira cobertura paga. Cada célula mostra {display === "absolute" ? "o número" : "o percentual"} de contratos cobertos entre os que já chegaram ao aniversário mensal. Aniversários futuros ficam em branco. “Pendente” indica evidência incompleta.</p>
      <details className={hint}>
        <summary className="flex min-h-11 cursor-pointer items-center font-medium focus-visible:ring-2 focus-visible:ring-ring">Como é calculado</summary>
        <p>Cada nova apólice inicia uma contratação, inclusive para o mesmo CPF. Substituições preservam a origem. O aniversário usa o dia inicial ou o último dia do mês quando ele for mais curto. Uma anuidade quitada conta enquanto houver cobertura. O encerramento efetivo interrompe a retenção.</p>
      </details>
      {coverage.excluded > 0 && <p className={hint}>Sem evidência suficiente na carteira para classificar {count(coverage.excluded, "contrato", "contratos")}.</p>}
      <AnalyticsDataTable table={{
        title: "Retenção por cobertura paga", scope: [frequencies[frequency], from ?? "Início da série", to ?? "Fim da série", `Posição em ${coverage.asOf}`],
        columns: ["Mês", "Contratos", ...offsets.flatMap(label => [`${label} cobertos`, `${label} elegíveis`, `${label} %`])],
        rows: rows.map(({ month, contracts, cells }) => [asMonth(month), contracts, ...cells.flatMap(cell =>
          cell ? [cell.uncertain ? "Pendente" : cell.paid, cell.eligible, cell.percent] : [null, null, null],
        )]),
      }} />
    </div>
  );
}
