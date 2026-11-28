import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import { formatInt, formatUSD } from "@/lib/format";
import { AnalyticsDataTable } from "./analytics-data-table";

type Payments = NonNullable<NonNullable<AnalyticsAggregates["financialEvidence"]>["insuredPayments"]>;

const hint = "text-xs leading-5 text-muted-foreground";
const number = "font-semibold tabular-nums text-foreground";
const asMonth = (month: string) => month.split("-").reverse().join("/");
const preciseUsd = (value: number) => formatUSD(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value: number, one: string, many: string) => `${formatInt(value)} ${value === 1 ? one : many}`;

export function InsuredLtvContent({ ltv }: Pick<Payments, "ltv">) {
  if (!ltv.insuredCount) return <p className={hint}>Nenhum pagamento atribuível a um segurado neste recorte.</p>;
  const value = ltv.totalUsdCents / 100;
  const average = value / ltv.insuredCount;
  return (
    <div className="space-y-3">
      <p className="text-2xl font-semibold tabular-nums">{preciseUsd(value)}</p>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 border-y border-border/70 py-2 text-xs">
        <div><dt className={hint}>Segurados com pagamento</dt><dd className={number}>{formatInt(ltv.insuredCount)}</dd></div>
        <div><dt className={hint}>Média por segurado</dt><dd className={number}>{preciseUsd(average)}</dd></div>
        <div><dt className={hint}>Pagamentos conciliados</dt><dd className={number}>{formatInt(ltv.paymentCount)}</dd></div>
      </dl>
      {ltv.status !== "complete" && (
        <p className={hint}>Cobertura parcial · {count(ltv.unattributedPaymentCount, "pagamento", "pagamentos")} sem identidade e {count(ltv.paymentIssues, "pendência", "pendências")} de conciliação.</p>
      )}
      {ltv.unallocatedPaymentCount > 0 && (
        <p className={hint}>{count(ltv.unallocatedPaymentCount, "pagamento", "pagamentos")} sem competência comprovada no histórico de cobrança.</p>
      )}
      <AnalyticsDataTable table={{
        title: "LTV em USD", scope: ["Prêmio bruto pago acumulado", "Histórico disponível"],
        columns: ["Indicador", "Valor"],
        rows: [["Total (USD)", value], ["Segurados", ltv.insuredCount], ["Média (USD)", average], ["Pagamentos atribuídos", ltv.paymentCount]],
      }} />
    </div>
  );
}

export function InsuredRiskContent({ risk }: { risk: NonNullable<AnalyticsAggregates["insuredRisk"]> }) {
  const rows: [string, number][] = [["Regulares", risk.regular], ["Em atraso", risk.late], ["Em pré-suspensão", risk.preSuspension]];
  return (
    <div className="space-y-3">
      <dl className="divide-y divide-border/70">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-xs">
            <dt>{label}</dt><dd className={number}>{formatInt(value)}</dd>
          </div>
        ))}
      </dl>
      {risk.policiesWithoutIdentity > 0 && <p className={hint}>A contagem exclui {count(risk.policiesWithoutIdentity, "apólice ativa", "apólices ativas")} sem identidade válida.</p>}
      <p className={hint}>Para calcular retenção e churn, é necessário comprovar quando cada vínculo foi encerrado.</p>
      <AnalyticsDataTable table={{ title: "Risco de perda do vínculo", scope: ["Segurados distintos com apólice ativa", "Posição atual"], columns: ["Situação", "Segurados"], rows }} />
    </div>
  );
}

export function InsuredCohortsContent({
  acquisitions, from, to,
}: Pick<Payments, "acquisitions"> & { from: string | null; to: string | null }) {
  const months = new Map<string, number>();
  for (const { date, insuredCount } of acquisitions.days) {
    if ((from && date < from) || (to && date > to)) continue;
    const month = date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + insuredCount);
  }
  const rows = [...months];
  const maximum = Math.max(1, ...months.values());
  return (
    <div className="space-y-3">
      {rows.length ? (
        <ol className="max-h-64 space-y-2 overflow-y-auto pr-1" aria-label="Primeiros pagamentos por mês">
          {rows.map(([month, count]) => (
            <li key={month} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-2 text-xs">
              <time dateTime={month}>{asMonth(month)}</time>
              <div className="h-1.5 rounded bg-muted" aria-hidden="true">
                <div style={{ width: `${(count / maximum) * 100}%` }} className="h-full rounded bg-info" />
              </div>
              <strong className={number}>{formatInt(count)}</strong>
            </li>
          ))}
        </ol>
      ) : <p className={hint}>Nenhum primeiro pagamento conciliado no período.</p>}
      <p className={hint}>O histórico disponível identifica o primeiro pagamento observado. A permanência por coorte exige posições históricas comprovadas.</p>
      {acquisitions.undatedInsuredCount > 0 && <p className={hint}>A série exclui {count(acquisitions.undatedInsuredCount, "segurado", "segurados")} com pagamento sem data atribuível.</p>}
      <AnalyticsDataTable table={{
        title: "Primeiros pagamentos por coorte", scope: [from ?? "Início da série", to ?? "Fim da série"],
        columns: ["Mês", "Segurados"], rows: rows.map(([month, count]) => [asMonth(month), count]),
      }} />
    </div>
  );
}
