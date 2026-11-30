import { ArrowUpRight, CircleAlert, History, Inbox } from "lucide-react";
import { getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import { getAnalyticsPortfolioHistory } from "@/lib/analytics-portfolio-history.functions";
import { analyticsDataSignals } from "@/lib/analytics/data-signals";
import type { AnalyticsTab } from "@/lib/analytics/module-config";
import { formatInt } from "@/lib/format";
import { analyticsDate as showDate, analyticsUsd, forecastCaptureLabel } from "./analytics-format";
import { comparablePortfolioPositions, recordedPortfolioPositions } from "./overview-trends";

const asCurrency = (cents: number | null | undefined) =>
  cents == null ? "—" : analyticsUsd(cents / 100);
const signedCount = new Intl.NumberFormat("pt-BR", { signDisplay: "exceptZero" });

type Point = { date: string; value: number };

function Sparkline({ points, label }: { points: Point[]; label: string }) {
  const first = points[0]!;
  const latest = points.at(-1)!;
  const minimum = Math.min(...points.map(({ value }) => value));
  const maximum = Math.max(...points.map(({ value }) => value));
  const dateStamp = (date: string) => Date.parse(date);
  const elapsed = dateStamp(latest.date) - dateStamp(first.date);
  const plot = points.map(({ date, value }) => ({
    x: 3 + (elapsed ? ((dateStamp(date) - dateStamp(first.date)) / elapsed) * 254 : 127),
    y: maximum === minimum ? 19 : 32 - ((value - minimum) / (maximum - minimum)) * 26,
  }));
  const last = plot.at(-1)!;
  const coordinates = plot.map(({ x, y }) => `${x},${y}`).join(" ");

  return (
    <svg viewBox="0 0 260 38" preserveAspectRatio="none" role="img" aria-label={label}>
      <polygon points={`3,36 ${coordinates} 257,36`} className="analytics-spark-fill" />
      <line x1="3" x2="257" y1="36" y2="36" className="analytics-spark-baseline" />
      <polyline points={coordinates} className="analytics-spark-line" />
      <line x1={last.x} x2={last.x} y1={last.y} y2={last.y + 0.1} className="analytics-spark-point" />
    </svg>
  );
}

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
  const reference = aggregates.financialHealth.referenceDate;
  const month = reference.slice(0, 7);
  const positions = history.data?.positions ?? [];
  const position = recordedPortfolioPositions(positions, reference).at(-1);
  const comparable = comparablePortfolioPositions(positions, reference).slice(-14);
  const previous = comparable.at(-2);
  const difference = position && previous ? position.active_policies - previous.active_policies : null;
  const portfolioTrend = comparable.map(({ as_of, active_policies }) => ({
    date: as_of,
    value: active_policies,
  }));
  const cash = aggregates.receiptComparison?.find((period) => period.month === month);
  const monthlyTransfer = aggregates.repasseByMonth.find((period) => period.month === month);
  const signals = analyticsDataSignals(aggregates.financialEvidence);

  let receiptsToDate = 0;
  const cashTrend = (aggregates.financialEvidence?.receipts.days ?? [])
    .filter(({ date }) => date.startsWith(month) && date <= reference)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, usdCents }) => {
      receiptsToDate += usdCents;
      return { date, value: receiptsToDate };
    });
  const hasCashTrend = cashTrend.length >= 4 && cash?.realized?.usdCents === receiptsToDate;
  const firstCashDate = cashTrend[0]?.date;
  const lastCashDate = cashTrend.at(-1)?.date;

  return (
    <div className="analytics-overview">
      <section className="analytics-executive" aria-labelledby="analytics-executive-heading">
        <header className="analytics-section-head">
          <div>
            <h2 id="analytics-executive-heading">Visão da operação</h2>
            <p>Posição de <time dateTime={reference}>{showDate(reference)}</time></p>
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
            <div>
              <dt>Recebido no mês</dt>
              <dd>
                <strong>{asCurrency(cash?.realized?.usdCents)}</strong>
                <small>
                  {cash?.realized?.status === "partial" ? "Cobertura parcial" : showDate(month)}
                </small>
              </dd>
              {hasCashTrend && firstCashDate && lastCashDate && (
                <dd className="analytics-ledger-trend">
                  <Sparkline
                    points={cashTrend}
                    label={`Recebimentos confirmados acumulados entre ${showDate(firstCashDate)} e ${showDate(lastCashDate)}`}
                  />
                </dd>
              )}
            </div>
            <div>
              <dt>Previsão inicial</dt>
              <dd>
                <strong>{asCurrency(cash?.initial?.usdCents)}</strong>
                <small>
                  {cash?.initial
                    ? `${forecastCaptureLabel(cash.initial)}${cash.initial.status === "partial" ? " · Parcial" : ""}`
                    : "Sem registro no mês"}
                </small>
              </dd>
            </div>
            <div>
              <dt>Repasses Excelsior</dt>
              <dd>
                <strong>{monthlyTransfer ? analyticsUsd(monthlyTransfer.excelsiorLiquido) : "—"}</strong>
                <small>{showDate(month)}</small>
              </dd>
            </div>
          </dl>
        </div>
      </section>
      <section className="analytics-brief" aria-labelledby="analytics-portfolio-heading">
        <header className="analytics-section-head">
          <h2 id="analytics-portfolio-heading">Evolução da carteira</h2>
          <button type="button" className="analytics-text-link" onClick={() => onNavigate("portfolio")}>
            Abrir Carteira <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </header>
        {position ? (
          <div className="analytics-brief-body">
            <p>Última posição registrada, <time dateTime={position.as_of}>{showDate(position.as_of)}</time></p>
            <p className="analytics-brief-number">
              {formatInt(position.active_policies)} <span>ativas</span>
            </p>
            {difference !== null && previous ? (
              <p className="analytics-position-note">
                <strong>{signedCount.format(difference)}</strong> desde {showDate(previous.as_of)}
              </p>
            ) : (
              <p className="analytics-position-note">Histórico ainda sem posições comparáveis.</p>
            )}
            {portfolioTrend.length >= 4 && (
              <figure className="analytics-position-trend">
                <Sparkline
                  points={portfolioTrend}
                  label={`Apólices ativas nas últimas ${formatInt(portfolioTrend.length)} posições comparáveis`}
                />
                <figcaption>
                  <time dateTime={portfolioTrend[0]!.date}>{showDate(portfolioTrend[0]!.date)}</time>
                  <time dateTime={position.as_of}>{showDate(position.as_of)}</time>
                </figcaption>
              </figure>
            )}
          </div>
        ) : (
          <div className="analytics-empty" role={history.isFetching ? "status" : undefined}>
            <History aria-hidden="true" size={18} />
            <p>{history.isFetching
              ? "Consultando posições registradas…"
              : history.isError || history.data?.available === false
                ? "Histórico de posições indisponível."
                : "Nenhuma posição registrada até esta data."}</p>
          </div>
        )}
      </section>
      <section className="analytics-watch" aria-labelledby="analytics-signals">
        <header className="analytics-section-head">
          <h2 id="analytics-signals">Pontos para acompanhar</h2>
        </header>
        {signals.length === 0 ? (
          <div className="analytics-empty">
            <Inbox aria-hidden="true" size={18} />
            <p>{aggregates.financialEvidence
              ? "Nenhum alerta financeiro neste recorte."
              : "Alertas financeiros indisponíveis."}</p>
          </div>
        ) : (
          <ul>
            {signals.map((signal) => (
              <li key={signal.kind}>
                <span>
                  <CircleAlert size={16} aria-hidden="true" />
                  <span>{signal.kind === "balance"
                    ? <><strong>{asCurrency(signal.usdCents)}</strong> em saldo vencido recuperável.{signal.coverage === "partial" && " Cobertura parcial."}</>
                    : <><strong>{formatInt(signal.paymentIssues)}</strong> pagamentos em análise. {formatInt(signal.unallocated)} sem mês confirmado.</>}
                  </span>
                </span>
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
