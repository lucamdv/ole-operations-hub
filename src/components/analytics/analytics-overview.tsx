import { ArrowUpRight } from "lucide-react";
import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import { analyticsDataSignals } from "@/lib/analytics/data-signals";
import type { AnalyticsTab } from "@/lib/analytics/module-config";
import { formatInt, formatUSD } from "@/lib/format";
import { getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getAnalyticsPortfolioHistory } from "@/lib/analytics-portfolio-history.functions";

const showMonth = (value: string) => value.split("-").reverse().join("/");
const asCurrency = (cents: number | null | undefined) => cents == null ? "—" : formatUSD(cents / 100);

export function AnalyticsOverview({
  aggregates,
  onNavigate,
}: {
  aggregates: AnalyticsAggregates;
  onNavigate: (tab: AnalyticsTab) => void;
}) {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const history = useQuery({
    queryKey: ["analytics", "portfolio-positions", user.id],
    queryFn: () => getAnalyticsPortfolioHistory(),
  });
  const position = history.data?.positions.at(-1);
  const previous = history.data?.positions.at(-2);
  const difference = position && previous ? position.active_policies - previous.active_policies : null;
  const reference = aggregates.financialHealth.referenceDate;
  const month = reference.slice(0, 7);
  const cash = aggregates.receiptComparison?.find((period) => period.month === month);
  const monthlyTransfer = aggregates.repasseByMonth.find((period) => period.month === month);
  const signals = analyticsDataSignals(aggregates.financialEvidence);

  const values = [
    { label: "Recebido no mês", value: asCurrency(cash?.realized?.usdCents), note: cash?.realized?.status === "partial" ? "Pagamentos confirmados até agora" : showMonth(month) },
    { label: "Previsão inicial", value: asCurrency(cash?.initial?.usdCents), note: cash?.initial ? "Primeira posição registrada no mês" : "Sem posição inicial registrada" },
    { label: "Repasses Excelsior", value: monthlyTransfer ? formatUSD(monthlyTransfer.excelsiorLiquido) : "—", note: showMonth(month) },
  ];
  return (
    <div className="analytics-overview">
      <section className="analytics-executive" aria-labelledby="analytics-executive-heading">
        <header className="analytics-section-head">
          <div>
            <h2 id="analytics-executive-heading">Visão da operação</h2>
            <p>Posição em {reference.split("-").reverse().join("/")}</p>
          </div>
          <button type="button" className="analytics-text-link" onClick={() => onNavigate("financial")}>
            Abrir Financeiro <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </header>
        <div className="analytics-executive-body">
          <div className="analytics-primary-value">
            <p>Apólices ativas</p>
            <strong>{formatInt(aggregates.portfolioStatus.activePolicies)}</strong>
            <span>{formatInt(aggregates.financialHealth.delinquentContracts)} inadimplentes</span>
          </div>
          <dl className="analytics-ledger">
            {values.map(({ label, value, note }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd><strong>{value}</strong><small>{note}</small></dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <section className="analytics-brief" aria-labelledby="analytics-portfolio-heading">
        <header className="analytics-section-head">
          <div>
            <h2 id="analytics-portfolio-heading">Evolução da carteira</h2>
            <p>{position ? "Desde a posição registrada anterior" : "Histórico de posições registradas"}</p>
          </div>
          <button type="button" className="analytics-text-link" onClick={() => onNavigate("portfolio")}>
            Abrir Carteira <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </header>
        <p className="analytics-brief-number">{difference === null ? "—" : `${difference > 0 ? "+" : ""}${formatInt(difference)}`}</p>
        <p>{difference === null ? "A comparação precisa de duas posições." : "apólices ativas de diferença"}</p>
      </section>
      <section className="analytics-watch" aria-labelledby="analytics-signals">
        <header className="analytics-section-head">
          <div>
            <h2 id="analytics-signals">Pontos para acompanhar</h2>
            <p>Alertas calculados com os dados disponíveis.</p>
          </div>
        </header>
        {signals.length === 0 ? <p>{aggregates.financialEvidence
          ? "Nenhum alerta financeiro neste recorte." : "Alertas financeiros indisponíveis."}</p> : (
          <ul>
            {signals.map(signal => (
              <li key={signal.kind}>
                {signal.kind === "balance"
                  ? <span><strong>{asCurrency(signal.usdCents)}</strong> em saldo vencido recuperável.{signal.coverage === "partial" && " Cobertura parcial."}</span>
                  : <span><strong>{formatInt(signal.paymentIssues)}</strong> pagamentos em análise. {formatInt(signal.unallocated)} sem mês confirmado.</span>}
                <button type="button" className="analytics-text-link" onClick={() => onNavigate("financial")}>
                  Ver análise <ArrowUpRight size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
