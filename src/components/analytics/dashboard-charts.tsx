import { Link } from "@tanstack/react-router";
import { AlertTriangle, Ban, ChevronDown, Clock3, PauseCircle, ShieldCheck } from "lucide-react";
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ResponsiveContainer } from "@/components/charts/in-view-container";
import { BeneficiaryRelationsPanel } from "@/components/analytics/beneficiary-relations-panel";
import { CollectionPositionPanel } from "@/components/analytics/collection-position-panel";
import { ContractScopeFilter } from "@/components/analytics/contract-scope-filter";
import { FinancialEvidencePanel } from "@/components/analytics/financial-evidence-panel";
import { InsuredCohortsContent, InsuredLtvContent, InsuredRiskContent } from "@/components/analytics/insured-metrics-panels";
import { ContextualFilters, PanelPeriodFields, PeriodFilter, type PanelPeriodControl } from "@/components/analytics/contextual-filters";
import { PortfolioAgeContent, PortfolioProfessionsPanel, PortfolioStatusContent } from "@/components/analytics/portfolio-profile-panels";
import { PortfolioHistoryPanel } from "@/components/analytics/portfolio-history-panel";
import { ReceiptComparisonPanel } from "@/components/analytics/receipt-comparison-panel";
import { InconsistencyRatePanel, OperationalRecurrencePanel } from "@/components/analytics/operational-audit-charts";
import { OperationalCorrectionHistogram, OperationalIssuanceChart } from "@/components/analytics/operational-emission-charts";
import { ReceiptForecastCaptureAction } from "@/components/analytics/receipt-forecast-capture-action";
import { useContractScope, type ContractScopeProps } from "@/hooks/use-contract-scope";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { REPASSE_RULES } from "@/lib/analytics/repasse-rules";
import { countChartLayout } from "@/lib/analytics/chart-presentation";
import {
  COLLECTION_AGE_RANGES,
  COLLECTION_STAGES,
  summarizeDocumentaryCollection,
} from "@/lib/analytics/documentary-collection";
import { useIsMobile } from "@/hooks/use-mobile";
import { ANALYTICS_MODULES, ANALYTICS_TABS, type AnalyticsChartId, type AnalyticsTab } from "@/lib/analytics/module-config";
import { scopePortfolioStatus } from "@/lib/analytics/contract-scope";
import { buildDynamicAgeHistogram, buildDynamicHistogram } from "@/lib/analytics/dashboard-core";
import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import { formatPanelPeriod } from "@/lib/analytics/date-filter";
import { derivePaymentTime, normalizePaymentTimeOptions, paymentTimeScope, PAYMENT_TIME_CADENCES, PAYMENT_TIME_PERSPECTIVES, type PaymentTimeOptions } from "@/lib/analytics/payment-time";
import { PaymentTimePanel } from "./payment-time-panel";
import { KNOWN_AUDIT_ERROR_TYPES } from "@/lib/audit/error-groups";
import { formatCompact, formatInt, formatUSD } from "@/lib/format";
import type { RecurrenceKpi } from "@/lib/kpis/derive";
import { cn } from "@/lib/utils";

export type { AnalyticsChartId } from "@/lib/analytics/module-config";

const GeographicIntelligence = lazy(async () => ({
  default: (await import("@/components/analytics/geographic-intelligence")).GeographicIntelligence,
}));

export interface AnalyticsCatalogItem {
  id: AnalyticsChartId;
  title: string;
  description: string;
  category: Exclude<AnalyticsTab, "overview">;
  categoryLabel: (typeof ANALYTICS_TABS)[number]["label"];
  chartType: "Indicadores" | "Histograma" | "Barras" | "Composto" | "Mapa" | "Linha" | "Matriz";
}

const CHART_METADATA: readonly Omit<AnalyticsCatalogItem, "category" | "categoryLabel">[] = [
  {
    id: "recurrence",
    title: "Reincidências por tipo de erro",
    description: "Ocorrências reincidentes no mês selecionado.",
    chartType: "Composto",
  },
  {
    id: "inconsistencyRate",
    title: "Taxa de Inconsistências",
    description: "Apólices reprovadas sobre unidades auditadas nas execuções elegíveis.",
    chartType: "Composto",
  },
  {
    id: "corrections",
    title: "Endossos de correção por apólice",
    description: "Distribuição dinâmica das correções na carteira.",
    chartType: "Histograma",
  },
  {
    id: "issuances",
    title: "Emissões por mês e por tipo",
    description: "Apólices, A de fatura, A de correção e C.",
    chartType: "Composto",
  },
  {
    id: "portfolioHistory",
    title: "Evolução da carteira ativa",
    description: "Série de posições contratuais registradas.",
    chartType: "Linha",
  },
  {
    id: "delinquencyHistory",
    title: "Evolução da inadimplência",
    description: "Cobertura e inadimplência das apólices ativas em cada posição.",
    chartType: "Linha",
  },
  {
    id: "portfolioStatus",
    title: "Situação das apólices",
    description: "Apólices ativas, canceladas e suspensas.",
    chartType: "Indicadores",
  },
  {
    id: "ageDistribution",
    title: "Segurados por faixa etária",
    description: "Distribuição dinâmica de idade dos segurados.",
    chartType: "Histograma",
  },
  {
    id: "beneficiaries",
    title: "Relações de beneficiários",
    description: "Beneficiários e apólices por parentesco na carteira atual.",
    chartType: "Barras",
  },
  {
    id: "professions",
    title: "Distribuição de profissões",
    description: "Ocupações dos segurados distintos na carteira atual.",
    chartType: "Barras",
  },
  {
    id: "geography",
    title: "Inteligência Geográfica",
    description: "Distribuição territorial da carteira com proteção de grupos pequenos.",
    chartType: "Mapa",
  },
  {
    id: "coveragePremium",
    title: "Prêmio gerado por cobertura",
    description: "Participação de cada cobertura no prêmio da carteira atual.",
    chartType: "Barras",
  },
  {
    id: "financialHealth",
    title: "Saúde financeira da carteira",
    description: "Contratos em conformidade, atrasados e inadimplentes.",
    chartType: "Indicadores",
  },
  {
    id: "ltv",
    title: "LTV dos segurados",
    description: "Prêmio bruto acumulado efetivamente pago em USD.",
    chartType: "Composto",
  },
  {
    id: "retention",
    title: "Retenção, cancelamentos e churn",
    description: "Risco atual por segurado e cobertura da série histórica.",
    chartType: "Indicadores",
  },
  {
    id: "cohorts",
    title: "Coortes de aquisição",
    description: "Segurados por mês do primeiro pagamento conciliado.",
    chartType: "Matriz",
  },
  {
    id: "repasse",
    title: "Repasse Excelsior mês a mês",
    description: "Repasse líquido e sua composição mensal.",
    chartType: "Composto",
  },
  {
    id: "collection",
    title: "Funil de cobrança",
    description: "Parcelas por documento e situação de cobrança na posição atual.",
    chartType: "Barras",
  },
  {
    id: "paymentTime",
    title: "Tempo médio para pagamento",
    description: "Intervalo entre a emissão comprovada e a quitação efetiva.",
    chartType: "Linha",
  },
  {
    id: "collectionAging",
    title: "Inadimplência por faixa de atraso",
    description: "Parcelas por documento em aberto, por dias após o vencimento.",
    chartType: "Barras",
  },
  {
    id: "cashForecast",
    title: "Previsão e recebimentos",
    description: "Agenda esperada, valores em aberto e caixa confirmado em USD.",
    chartType: "Composto",
  },
] as const;

export const ANALYTICS_CHART_DIRECTORY: readonly AnalyticsCatalogItem[] = CHART_METADATA.map((chart) => {
  const category = ANALYTICS_MODULES[chart.id].tab;
  const categoryLabel = ANALYTICS_TABS.find(({ id }) => id === category)!.label;
  return { ...chart, category, categoryLabel };
});
export const ANALYTICS_CATALOG = ANALYTICS_CHART_DIRECTORY.filter(({ id }) => id !== "financialHealth");

export interface AnalyticsRangeBounds {
  from: string | null;
  to: string | null;
}

const tooltipProps = {
  contentStyle: {
    background: "var(--surface-2)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    fontSize: 12,
  },
  cursor: { fill: "var(--accent)", opacity: 0.3 },
} as const;

const chartXAxisProps = {
  stroke: "var(--muted-foreground)",
  fontSize: 11,
  axisLine: false,
  tickLine: false,
  tickMargin: 10,
} as const;

const chartYAxisProps = {
  stroke: "var(--muted-foreground)",
  fontSize: 11,
  axisLine: false,
  tickLine: false,
  tickMargin: 8,
  width: 42,
  allowDecimals: false,
} as const;

function monthInRange(month: string, bounds: AnalyticsRangeBounds) {
  if (bounds.from && month < bounds.from.slice(0, 7)) return false;
  if (bounds.to && month > bounds.to.slice(0, 7)) return false;
  return true;
}

function numberLabel(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? formatInt(number) : "";
}

function normalizedError(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleUpperCase("pt-BR")
    .replace(/\s+/g, " ");
}

export function AnalyticsCard({
  title,
  subtitle,
  actions,
  className,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      data-export="chart"
      data-title={title}
      className={cn("panel flex h-full min-w-0 flex-col overflow-hidden p-4 sm:p-5", className)}
    >
      <div className="analytics-chart-heading mb-4 flex min-h-12 shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold leading-5">{title}</h2>
          {subtitle ? (
            <p className="mt-0.5 max-w-3xl text-[11px] leading-4 text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
        </div>
        {actions}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="analytics-chart-empty flex min-h-[240px] flex-1 items-center justify-center px-4 text-center text-[12px] text-muted-foreground">
      {text}
    </div>
  );
}

function DocumentaryCollectionChart({
  id,
  aggregates,
  bounds,
}: {
  id: "collection" | "collectionAging";
  aggregates: AnalyticsAggregates;
  bounds: AnalyticsRangeBounds;
}) {
  const position = aggregates.documentaryCollection;
  const { referenceDate, thresholdDays } = aggregates.financialHealth;
  const summary = summarizeDocumentaryCollection(position, bounds);
  const aging = id === "collectionAging";
  const meta = ANALYTICS_CHART_DIRECTORY.find((item) => item.id === id)!;
  if (aggregates.financialEvidence?.collection) {
    return (
      <AnalyticsCard
        title={meta.title}
        subtitle="Obrigações reconciliadas na posição atual."
        className="shadow-none"
      >
        <CollectionPositionPanel aging={aging} data={aggregates.financialEvidence.collection} bounds={bounds} />
      </AnalyticsCard>
    );
  }
  const rows = aging
    ? COLLECTION_AGE_RANGES.map((label, index) => ({ label, count: summary.aging[index] ?? 0 }))
    : Object.entries(summary.stages).map(([stage, count]) => ({
        label: COLLECTION_STAGES[stage as keyof typeof COLLECTION_STAGES],
        count,
      }));
  const max = Math.max(...rows.map(({ count }) => count));
  const total = aging ? summary.stages.late + summary.stages.delinquent : summary.total;
  const openCount = aging ? total : total - summary.stages.settled;
  const reconciled = aging && !bounds.from && !bounds.to ? aggregates.financialEvidence?.aging : undefined;
  const nonPayable = aging ? summary.nonPayableOverdue : summary.nonPayableOpen;
  const dateLabel = (day: string) => day.split("-").reverse().join("/");
  const { from, to } = bounds;
  let dueLabel = "Vencimento em todo o período";
  if (from && to) {
    dueLabel = from === to
      ? `Vencimento em ${dateLabel(from)}`
      : `Vencimento de ${dateLabel(from)} a ${dateLabel(to)}`;
  } else if (from) {
    dueLabel = `Vencimento a partir de ${dateLabel(from)}`;
  } else if (to) {
    dueLabel = `Vencimento até ${dateLabel(to)}`;
  }

  return (
    <AnalyticsCard title={meta.title} subtitle={meta.description}>
      <p className="mb-3 text-xs text-muted-foreground">
        Posição em {dateLabel(referenceDate)}. Inadimplência a partir de{" "}
        {thresholdDays} {thresholdDays === 1 ? "dia" : "dias"} de atraso.
      </p>
      {max > 0 ? (
        <ul aria-label={aging ? "Parcelas por faixa" : "Parcelas por situação"} className="space-y-3">
          {rows.map(({ label, count }) => (
            <li key={label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1">
              <span className="text-xs">{label}</span>
              <span className="text-right text-xs font-semibold tabular-nums">{formatInt(count)}</span>
              <div aria-hidden="true" className="col-span-2 h-2 rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-primary/80"
                  style={{ width: `${(count / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-xs text-muted-foreground">
          Nenhuma parcela {aging ? "em atraso " : "classificável "}no período de vencimento.
        </p>
      )}
      <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
        {formatInt(total)} {total === 1 ? "parcela documental" : "parcelas documentais"} no recorte.
        {" "}{dueLabel}.
        {position.unclassifiedDocuments > 0 && (
          <> {formatInt(position.unclassifiedDocuments)} sem classificação na base carregada.</>
        )}
      </p>
      {openCount > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          De {formatInt(openCount)} em aberto, {formatInt(nonPayable)} sem possibilidade de pagamento
          pela situação atual da apólice. A elegibilidade das demais depende de reconciliação.
        </p>
      )}
      {reconciled && (
        <p className="mt-2 text-xs text-muted-foreground">
          Saldo vencido recuperável conciliado ·{" "}
          {reconciled.status === "unavailable"
            ? "indisponível"
            : formatUSD(reconciled.recoverableUsdCents / 100, { maximumFractionDigits: 2 })}
          {reconciled.status === "partial" ? " · cobertura parcial" : ""}
        </p>
      )}
    </AnalyticsCard>
  );
}

function RevenueSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-surface-2/55 px-3 py-2.5">
      <div className="text-[9.5px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 truncate font-mono text-[13px] font-semibold tabular-nums text-foreground sm:text-[14px]">
        {value}
      </div>
    </div>
  );
}

const noContractSelection = "Nenhuma situação selecionada.";

export function PortfolioStatusPanel({
  aggregates,
  ...selection
}: { aggregates: AnalyticsAggregates } & ContractScopeProps) {
  const scope = useContractScope("portfolioStatus", selection);
  if (aggregates.portfolioProfile) {
    return (
      <AnalyticsCard
        title="Situação das apólices"
        subtitle="Posição contratual atual das apólices selecionadas."
        actions={<ContractScopeFilter {...scope} />}
        className="shadow-none"
      >
        <PortfolioStatusContent profile={aggregates.portfolioProfile} states={scope.states} settingsKey={scope.settingsKey} />
      </AnalyticsCard>
    );
  }
  const status = scopePortfolioStatus(aggregates.portfolioStatus, scope.states);
  return (
    <AnalyticsCard
      title="Situação das apólices"
      subtitle="Posição contratual atual das apólices selecionadas."
      actions={<ContractScopeFilter {...scope} />}
    >
      {scope.states.length === 0 ? (
        <EmptyChart text={noContractSelection} />
      ) : (
        <>
          <p className="mb-3 text-xs text-muted-foreground" aria-live="polite">
            {formatInt(status.totalPolicies)} no escopo
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {scope.states.includes("ATIVA") && (
              <PortfolioStatusMetric
                icon={<ShieldCheck className="h-4 w-4" />}
                label="Apólices ativas"
                value={status.activePolicies}
                hint="inclui pagas, abertas, atrasadas e inadimplentes"
                tone="active"
              />
            )}
            {scope.states.includes("SUSPENSA") && (
              <PortfolioStatusMetric
                icon={<PauseCircle className="h-4 w-4" />}
                label="Apólices suspensas"
                value={status.suspendedPolicies}
                hint="endosso C por inadimplência"
                tone="suspended"
              />
            )}
            {scope.states.includes("CANCELADA") && (
              <PortfolioStatusMetric
                icon={<Ban className="h-4 w-4" />}
                label="Apólices canceladas"
                value={status.cancelledPolicies}
                hint="resilição ou encerramento documental confirmado"
                tone="cancelled"
              />
            )}
          </div>
        </>
      )}
    </AnalyticsCard>
  );
}

function PortfolioStatusMetric({
  icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  hint: string;
  tone: "active" | "suspended" | "cancelled";
}) {
  const styles = {
    active: "border-success/25 bg-success/5 text-success",
    suspended: "border-violet-500/25 bg-violet-500/5 text-violet-600 dark:text-violet-400",
    cancelled: "border-destructive/25 bg-destructive/5 text-destructive",
  };
  return (
    <div className={cn("rounded-2xl border p-4", styles[tone])}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[10px] font-semibold uppercase tracking-wider">{label}</span>
        {icon}
      </div>
      <div className="mt-3 font-mono text-[30px] font-semibold leading-none tabular-nums">
        {formatInt(value)}
      </div>
      <div className="mt-2 text-[10.5px] leading-4 text-muted-foreground">{hint}</div>
    </div>
  );
}

export function PolicyAgeHistogram({
  aggregates,
  ...selection
}: { aggregates: AnalyticsAggregates } & ContractScopeProps) {
  const scope = useContractScope("ageDistribution", selection);
  if (aggregates.portfolioProfile) {
    return (
      <AnalyticsCard
        title="Segurados por faixa etária"
        actions={<ContractScopeFilter {...scope} />}
        className="shadow-none"
      >
        <PortfolioAgeContent profile={aggregates.portfolioProfile} states={scope.states} settingsKey={scope.settingsKey} thresholdDays={aggregates.financialHealth.thresholdDays} />
      </AnalyticsCard>
    );
  }
  const ages = aggregates.policyAges
    .filter((policy) => scope.states.includes(policy.state))
    .map((policy) => policy.age);
  const data = buildDynamicAgeHistogram(ages);
  const layout = countChartLayout(data.map(({ count }) => count));
  const selectedPolicies = scopePortfolioStatus(
    aggregates.portfolioStatus,
    scope.states,
  ).totalPolicies;
  const missingAges = Math.max(0, selectedPolicies - ages.length);

  return (
    <AnalyticsCard
      title="Apólices por faixa etária"
      subtitle="Cada apólice selecionada contribui com a idade do seu segurado. Os intervalos se adaptam às idades disponíveis."
      actions={<ContractScopeFilter {...scope} />}
    >
      {scope.states.length > 0 && (
        <div
          className="mb-3 flex flex-wrap gap-2 text-[10px] text-muted-foreground"
          aria-live="polite"
        >
          <span className="rounded-full bg-surface-2 px-2.5 py-1">
            {formatInt(ages.length)} de {formatInt(selectedPolicies)} com idade identificada
          </span>
          {missingAges > 0 ? (
            <span className="rounded-full bg-surface-2 px-2.5 py-1">
              {formatInt(missingAges)} sem data válida
            </span>
          ) : null}
        </div>
      )}
      {data.length === 0 ? (
        <EmptyChart
          text={
            scope.states.length === 0
              ? noContractSelection
              : selectedPolicies === 0
                ? "Não há apólices nas situações selecionadas."
                : "Não há datas de nascimento válidas nas apólices selecionadas."
          }
        />
      ) : (
        <div className="w-full min-w-0" style={{ height: layout.height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 28, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis {...chartXAxisProps} dataKey="label" />
              <YAxis {...chartYAxisProps} ticks={layout.ticks} domain={layout.domain} />
              <Tooltip
                {...tooltipProps}
                formatter={(value) => [formatInt(Number(value)), "Apólices"]}
                labelFormatter={(label) => `${label} anos`}
              />
              <Bar
                dataKey="count"
                name="Apólices"
                fill="var(--info)"
                radius={[6, 6, 0, 0]}
                maxBarSize={layout.maxBarSize}
              >
                <LabelList
                  dataKey="count"
                  position="top"
                  formatter={numberLabel}
                  fill="var(--foreground)"
                  fontSize={11}
                  fontWeight={600}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </AnalyticsCard>
  );
}

interface CoverageChartDatum {
  code: string | null;
  coverage: string;
  displayName: string;
  premiumUsd: number;
  excelsiorUsd: number;
  oleUsd: number;
  brokerageUsd: number;
  visiblePremiumUsd: number;
  policies: number;
}

type CoverageRecipient = "excelsior" | "ole" | "brokerage";
type CoverageRecipientVisibility = Record<CoverageRecipient, boolean>;

const COVERAGE_RECIPIENTS = [
  {
    id: "excelsior" as const,
    label: "Excelsior",
    description: "Prêmio direto",
    dataKey: "excelsiorUsd" as const,
    color: "var(--primary)",
  },
  {
    id: "ole" as const,
    label: "Olé",
    description: "Demais componentes",
    dataKey: "oleUsd" as const,
    color: "var(--success)",
  },
  {
    id: "brokerage" as const,
    label: "Corretagem",
    description: "Recebida para repasse",
    dataKey: "brokerageUsd" as const,
    color: "var(--warning)",
  },
] as const;

const INITIAL_COVERAGE_VISIBILITY: CoverageRecipientVisibility = {
  excelsior: true,
  ole: true,
  brokerage: true,
};

export function CoveragePremiumChart({
  aggregates,
  bounds,
  periodControl,
  ...selection
}: {
  aggregates: AnalyticsAggregates;
  bounds: AnalyticsRangeBounds;
  periodControl?: PanelPeriodControl;
} & ContractScopeProps) {
  const scope = useContractScope("coveragePremium", selection);
  const mobile = useIsMobile();
  const [visibleRecipients, setVisibleRecipients] = useState<CoverageRecipientVisibility>(
    INITIAL_COVERAGE_VISIBILITY,
  );
  const coverageRows = useMemo(() => {
    const byCoverage = new Map<string, CoverageChartDatum>();
    for (const row of scope.states.flatMap((state) => aggregates.coveragePremiumsByState[state])) {
      if (row.month && !monthInRange(row.month, bounds)) continue;
      if (!row.month && (bounds.from || bounds.to)) continue;
      const key = row.code?.trim() || normalizedError(row.coverage);
      const current = byCoverage.get(key) ?? {
        code: row.code,
        coverage: row.coverage,
        displayName: row.coverage,
        premiumUsd: 0,
        excelsiorUsd: 0,
        oleUsd: 0,
        brokerageUsd: 0,
        visiblePremiumUsd: 0,
        policies: 0,
      };
      current.premiumUsd += row.premiumUsd;
      current.excelsiorUsd += row.excelsiorUsd;
      current.oleUsd += row.oleUsd;
      current.brokerageUsd += row.brokerageUsd;
      current.policies += row.policies;
      byCoverage.set(key, current);
    }
    return Array.from(byCoverage.values(), (row) => ({
      ...row,
      displayName: row.coverage.length > 28 ? `${row.coverage.slice(0, 27)}…` : row.coverage,
    }));
  }, [aggregates.coveragePremiumsByState, bounds, scope.states]);
  const data = useMemo(
    () =>
      coverageRows
        .map((row) => ({
          ...row,
          visiblePremiumUsd:
            (visibleRecipients.excelsior ? row.excelsiorUsd : 0) +
            (visibleRecipients.ole ? row.oleUsd : 0) +
            (visibleRecipients.brokerage ? row.brokerageUsd : 0),
        }))
        .filter((row) => row.visiblePremiumUsd > 0)
        .sort(
          (left, right) =>
            right.visiblePremiumUsd - left.visiblePremiumUsd ||
            left.coverage.localeCompare(right.coverage, "pt-BR"),
        ),
    [coverageRows, visibleRecipients],
  );
  const totals = coverageRows.reduce(
    (sum, row) => ({
      excelsiorUsd: sum.excelsiorUsd + row.excelsiorUsd,
      oleUsd: sum.oleUsd + row.oleUsd,
      brokerageUsd: sum.brokerageUsd + row.brokerageUsd,
      visiblePremiumUsd:
        sum.visiblePremiumUsd +
        (visibleRecipients.excelsior ? row.excelsiorUsd : 0) +
        (visibleRecipients.ole ? row.oleUsd : 0) +
        (visibleRecipients.brokerage ? row.brokerageUsd : 0),
    }),
    { excelsiorUsd: 0, oleUsd: 0, brokerageUsd: 0, visiblePremiumUsd: 0 },
  );
  const chartHeight = Math.max(140, data.length * 42 + 42);
  const activeRecipients = COVERAGE_RECIPIENTS.filter(
    (recipient) => visibleRecipients[recipient.id],
  );
  const toggleRecipient = (recipient: CoverageRecipient) => {
    setVisibleRecipients((current) => {
      const enabled = COVERAGE_RECIPIENTS.filter((item) => current[item.id]).length;
      if (current[recipient] && enabled === 1) return current;
      return { ...current, [recipient]: !current[recipient] };
    });
  };
  const barRadius = (recipient: CoverageRecipient): [number, number, number, number] => {
    if (activeRecipients.length === 1) return [6, 6, 6, 6];
    if (activeRecipients[0]?.id === recipient) return [6, 0, 0, 6];
    if (activeRecipients.at(-1)?.id === recipient) return [0, 6, 6, 0];
    return [0, 0, 0, 0];
  };

  return (
    <AnalyticsCard
      title="Prêmio gerado por cobertura"
      subtitle="Prêmio contratado na carteira atual. O período limita o mês de emissão, e a situação é a da posição atual."
      actions={<ContractScopeFilter {...scope} period={periodControl} />}
    >
      {scope.states.length === 0 ? (
        <EmptyChart text={noContractSelection} />
      ) : coverageRows.length === 0 ? (
        <EmptyChart text="Sem prêmio contratado em USD no escopo selecionado." />
      ) : (
        <>
          <p aria-live="polite" className="mb-3 text-xs text-muted-foreground">
            Total visível · {formatUSD(totals.visiblePremiumUsd, { maximumFractionDigits: 2 })}
          </p>
          <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-border/70 bg-surface-2/35 p-3">
            <div
              role="group"
              aria-label="Filtrar destinatários do prêmio"
              className="flex flex-wrap items-center gap-2"
            >
              <span className="mr-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Mostrar
              </span>
              {COVERAGE_RECIPIENTS.map((recipient) => (
                <button
                  key={recipient.id}
                  type="button"
                  aria-pressed={visibleRecipients[recipient.id]}
                  onClick={() => toggleRecipient(recipient.id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-[10.5px] font-medium transition",
                    visibleRecipients[recipient.id]
                      ? "border-border bg-surface text-foreground shadow-sm"
                      : "border-transparent bg-transparent text-muted-foreground opacity-55 hover:opacity-100",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: recipient.color }}
                  />
                  {recipient.label}
                </button>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {COVERAGE_RECIPIENTS.map((recipient) => (
                <CoverageRecipientSummary
                  key={recipient.id}
                  label={recipient.label}
                  description={recipient.description}
                  color={recipient.color}
                  value={totals[recipient.dataKey]}
                  active={visibleRecipients[recipient.id]}
                />
              ))}
            </div>
          </div>
          {data.length === 0 ? (
            <EmptyChart text="Sem valores para os destinatários selecionados neste período." />
          ) : (
            <div className="max-h-[620px] min-w-0 overflow-y-auto pr-1">
              <div className="w-full min-w-0" style={{ height: chartHeight }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data}
                    layout="vertical"
                    margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
                  >
                    <CartesianGrid
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      horizontal={false}
                    />
                    <XAxis
                      {...chartXAxisProps}
                      type="number"
                      tickFormatter={(value) => `$${formatCompact(Number(value))}`}
                    />
                    <YAxis
                      {...chartYAxisProps}
                      type="category"
                      dataKey="displayName"
                      width={mobile ? 105 : 156}
                      allowDecimals={undefined}
                    />
                    <Tooltip
                      {...tooltipProps}
                      cursor={{ fill: "var(--accent)", opacity: 0.35 }}
                      content={<CoveragePremiumTooltip visibleRecipients={visibleRecipients} />}
                    />
                    {visibleRecipients.excelsior ? (
                      <Bar
                        dataKey="excelsiorUsd"
                        name="Excelsior"
                        stackId="coverage-premium"
                        fill="var(--primary)"
                        radius={barRadius("excelsior")}
                        maxBarSize={26}
                      />
                    ) : null}
                    {visibleRecipients.ole ? (
                      <Bar
                        dataKey="oleUsd"
                        name="Olé"
                        stackId="coverage-premium"
                        fill="var(--success)"
                        radius={barRadius("ole")}
                        maxBarSize={26}
                      />
                    ) : null}
                    {visibleRecipients.brokerage ? (
                      <Bar
                        dataKey="brokerageUsd"
                        name="Corretagem para repasse"
                        stackId="coverage-premium"
                        fill="var(--warning)"
                        radius={barRadius("brokerage")}
                        maxBarSize={26}
                      />
                    ) : null}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
    </AnalyticsCard>
  );
}

function CoverageRecipientSummary({
  label,
  description,
  color,
  value,
  active,
}: {
  label: string;
  description: string;
  color: string;
  value: number;
  active: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border/60 bg-surface px-3 py-2.5 transition-opacity",
        !active && "opacity-45",
      )}
    >
      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
        {label}
      </div>
      <div className="mt-1.5 font-mono text-[14px] font-semibold tabular-nums">
        {formatUSD(value, { maximumFractionDigits: 2 })}
      </div>
      <div className="mt-0.5 text-[9.5px] text-muted-foreground">{description}</div>
    </div>
  );
}

function CoveragePremiumTooltip({
  active,
  payload,
  visibleRecipients,
}: {
  active?: boolean;
  payload?: Array<{ payload: CoverageChartDatum }>;
  visibleRecipients: CoverageRecipientVisibility;
}) {
  if (!active || !payload?.[0]) return null;
  const row = payload[0].payload;
  return (
    <div className="min-w-[220px] rounded-xl border border-border bg-surface/95 p-3 shadow-elevated backdrop-blur">
      <div className="max-w-[280px] text-[11px] font-semibold leading-4">{row.coverage}</div>
      {row.code ? (
        <div className="mt-0.5 font-mono text-[9.5px] text-muted-foreground">{row.code}</div>
      ) : null}
      <div className="mt-2.5 space-y-1.5 border-t border-border/70 pt-2.5">
        {COVERAGE_RECIPIENTS.filter((recipient) => visibleRecipients[recipient.id]).map(
          (recipient) => (
            <div key={recipient.id} className="flex items-center justify-between gap-6 text-[11px]">
              <span className="flex items-center gap-2 text-muted-foreground">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: recipient.color }}
                />
                {recipient.label}
              </span>
              <span className="font-mono tabular-nums">
                {formatUSD(row[recipient.dataKey], { maximumFractionDigits: 2 })}
              </span>
            </div>
          ),
        )}
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-6 border-t border-border/70 pt-2.5 text-[11px]">
        <span className="font-medium text-muted-foreground">Total visível</span>
        <span className="font-mono font-semibold tabular-nums">
          {formatUSD(row.visiblePremiumUsd, { maximumFractionDigits: 2 })}
        </span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-6 text-[11px]">
        <span className="text-muted-foreground">Apólices</span>
        <span className="font-mono tabular-nums">{formatInt(row.policies)}</span>
      </div>
    </div>
  );
}

export function FinancialHealthPanel({ aggregates }: { aggregates: AnalyticsAggregates }) {
  const health = aggregates.financialHealth;
  const referenceLabel = new Intl.DateTimeFormat("pt-BR").format(
    new Date(`${health.referenceDate}T12:00:00.000Z`),
  );
  return (
    <AnalyticsCard
      title="Saúde financeira da carteira"
      subtitle={`As ${formatInt(health.activeContracts)} apólices ativas estão distribuídas em três faixas exclusivas. Posição em ${referenceLabel}.`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border bg-surface-2 px-2.5 py-1 font-mono text-[10px] text-muted-foreground">
            Base ativa · {formatInt(health.activeContracts)}
          </span>
          <Link
            to="/configuracoes"
            className="rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-[10.5px] font-medium text-muted-foreground transition hover:text-foreground"
          >
            Alterar prazo
          </Link>
        </div>
      }
    >
      <div className="grid gap-3 md:grid-cols-3">
        <HealthMetric
          icon={<ShieldCheck className="h-4 w-4" />}
          label="Contratos em conformidade"
          value={formatInt(health.compliantContracts)}
          tone="success"
          hint="sem atraso ou inadimplência"
        />
        <HealthMetric
          icon={<Clock3 className="h-4 w-4" />}
          label="Contratos atrasados"
          value={formatInt(health.lateContracts)}
          tone="warning"
          hint={`1 a ${Math.max(1, health.thresholdDays - 1)} dias`}
          money={formatUSD(health.lateRevenueUsd, { maximumFractionDigits: 2 })}
        />
        <HealthMetric
          icon={<AlertTriangle className="h-4 w-4" />}
          label="Contratos inadimplentes"
          value={formatInt(health.delinquentContracts)}
          tone="destructive"
          hint={`${health.thresholdDays}+ dias`}
          money={formatUSD(health.delinquentRevenueUsd, { maximumFractionDigits: 2 })}
        />
      </div>
      <div className="mt-3 rounded-xl border border-border/70 bg-surface-2/35 px-3 py-2 text-[11px] text-muted-foreground">
        Em conformidade + atrasados + inadimplentes = {formatInt(health.activeContracts)} apólices
        ativas. Cada contrato aparece somente uma vez, sempre na faixa mais crítica.
      </div>
    </AnalyticsCard>
  );
}

function HealthMetric({
  icon,
  label,
  value,
  tone,
  hint,
  money,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  tone: "success" | "warning" | "destructive";
  hint: string;
  money?: string;
}) {
  const styles = {
    success: "border-success/25 bg-success/5 text-success",
    warning: "border-warning/25 bg-warning/5 text-warning",
    destructive: "border-destructive/25 bg-destructive/5 text-destructive",
  };
  return (
    <div className={cn("rounded-2xl border p-4", styles[tone])}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[10px] font-semibold uppercase tracking-wider">{label}</span>
        {icon}
      </div>
      <div className="mt-3 font-mono text-[30px] font-semibold leading-none tabular-nums">
        {value}
      </div>
      <div className="mt-2 text-[10.5px] text-muted-foreground">{hint}</div>
      {money ? (
        <div className="mt-3 border-t border-current/15 pt-3">
          <div className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
            Receita exposta
          </div>
          <div className="mt-1 font-mono text-[14px] font-semibold tabular-nums text-foreground">
            {money}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function RecurrencePanel({
  recurrence,
  month,
  onMonthChange,
  loading,
  monthControl,
}: {
  recurrence: RecurrenceKpi | null;
  month: string;
  onMonthChange?: (month: string) => void;
  loading?: boolean;
  monthControl?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => {
    const counts = new Map(
      (recurrence?.porTipo ?? []).map((item) => [
        normalizedError(item.tipoErro),
        item.reincidencias,
      ]),
    );
    return KNOWN_AUDIT_ERROR_TYPES.map((tipoErro) => ({
      tipoErro,
      reincidencias: counts.get(normalizedError(tipoErro)) ?? 0,
    })).sort(
      (left, right) =>
        right.reincidencias - left.reincidencias ||
        left.tipoErro.localeCompare(right.tipoErro, "pt-BR"),
    );
  }, [recurrence]);
  const max = Math.max(1, ...rows.map((row) => row.reincidencias));

  return (
    <AnalyticsCard
      title="Reincidências por tipo de erro"
      subtitle="Visão mensal dos erros conhecidos. Persistências da mesma ocorrência dentro do mês são contadas uma única vez."
      actions={
        monthControl ?? (
          <label className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Mês
            <input
              type="month"
              value={month}
              onChange={(event) => onMonthChange?.(event.target.value)}
              disabled={!onMonthChange}
              className="h-8 rounded-lg border border-border bg-surface-2 px-2 font-mono text-[11px] text-foreground outline-none focus:border-primary disabled:opacity-70"
            />
          </label>
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <MiniMetric label="Reincidências" value={formatInt(recurrence?.total ?? 0)} />
        <MiniMetric label="Runs no mês" value={formatInt(recurrence?.runs ?? 0)} />
        <MiniMetric label="Tipos monitorados" value={formatInt(rows.length)} />
      </div>

      <Collapsible open={open} onOpenChange={setOpen} className="mt-4">
        <CollapsibleTrigger className="flex w-full items-center justify-between rounded-xl border border-border bg-surface-2/45 px-3 py-2.5 text-left transition hover:bg-surface-2">
          <span>
            <span className="block text-[11.5px] font-medium">
              {open ? "Recolher erros monitorados" : "Ver todos os erros monitorados"}
            </span>
            <span className="mt-0.5 block text-[10px] text-muted-foreground">
              {loading
                ? "Atualizando…"
                : `${rows.filter((row) => row.reincidencias > 0).length} com ocorrência no mês`}
            </span>
          </span>
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-2 divide-y divide-border/70 overflow-hidden rounded-xl border border-border">
            {rows.map((row) => (
              <div
                key={row.tipoErro}
                className="grid grid-cols-[minmax(0,1fr)_80px_34px] items-center gap-3 px-3 py-2.5"
              >
                <span className="text-[10.5px] font-medium leading-4">{row.tipoErro}</span>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full bg-primary transition-[width]"
                    style={{ width: `${(row.reincidencias / max) * 100}%` }}
                  />
                </div>
                <span className="text-right font-mono text-[11px] font-semibold tabular-nums">
                  {formatInt(row.reincidencias)}
                </span>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </AnalyticsCard>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-surface-2/45 px-3 py-3">
      <div className="text-[9.5px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1.5 font-mono text-[20px] font-semibold tabular-nums">{value}</div>
    </div>
  );
}

export function CorrectionHistogram({
  aggregates,
  bounds,
}: {
  aggregates: AnalyticsAggregates;
  bounds: AnalyticsRangeBounds;
}) {
  const data = useMemo(
    () =>
      buildDynamicHistogram(
        aggregates.correctionsByPolicy.map(
          (policy) => policy.correctionMonths.filter((month) => monthInRange(month, bounds)).length,
        ),
      ),
    [aggregates.correctionsByPolicy, bounds],
  );
  const totalCorrections = aggregates.correctionsByPolicy.reduce(
    (sum, policy) =>
      sum + policy.correctionMonths.filter((month) => monthInRange(month, bounds)).length,
    0,
  );
  const layout = countChartLayout(data.map(({ count }) => count));

  return (
    <AnalyticsCard
      title="Endossos de correção por apólice"
      subtitle="Histograma da quantidade de emissões A acima da cadência mensal esperada. Os intervalos se ajustam à amplitude real da carteira."
      actions={
        <span className="rounded-full border border-border bg-surface-2 px-2.5 py-1 font-mono text-[10px] text-muted-foreground">
          {formatInt(totalCorrections)} correções
        </span>
      }
    >
      {data.length === 0 ? (
        <EmptyChart text="Sem apólices para compor o histograma." />
      ) : (
        <div className="w-full min-w-0" style={{ height: layout.height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 28, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis {...chartXAxisProps} dataKey="label" />
              <YAxis {...chartYAxisProps} ticks={layout.ticks} domain={layout.domain} />
              <Tooltip
                {...tooltipProps}
                formatter={(value) => [formatInt(Number(value)), "Apólices"]}
                labelFormatter={(label) => `${label} correção(ões)`}
              />
              <Bar
                dataKey="count"
                name="Apólices"
                fill="var(--primary)"
                radius={[6, 6, 0, 0]}
                maxBarSize={layout.maxBarSize}
              >
                <LabelList
                  dataKey="count"
                  position="top"
                  formatter={numberLabel}
                  fill="var(--foreground)"
                  fontSize={11}
                  fontWeight={600}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </AnalyticsCard>
  );
}

type IssuanceFilter = "all" | "A" | "C" | "policy";

export function IssuancesChart({
  aggregates,
  bounds,
}: {
  aggregates: AnalyticsAggregates;
  bounds: AnalyticsRangeBounds;
}) {
  const [filter, setFilter] = useState<IssuanceFilter>("all");
  const data = useMemo(
    () =>
      aggregates.issuancesByMonth
        .filter((row) => monthInRange(row.month, bounds))
        .map((row) => ({
          ...row,
          trend:
            filter === "A"
              ? row.endossoAFatura + row.endossoACorrecao
              : filter === "C"
                ? row.endossoC
                : filter === "policy"
                  ? row.apolices
                  : 0,
        })),
    [aggregates.issuancesByMonth, bounds, filter],
  );

  return (
    <AnalyticsCard
      title="Emissões por mês e por tipo"
      subtitle="A separa a cadência regular de faturas das correções excedentes. Selecione uma família para exibir sua linha de tendência."
      actions={
        <div className="flex items-center gap-1 rounded-xl border border-border bg-surface-2 p-1">
          {(
            [
              ["all", "Todos"],
              ["A", "A"],
              ["C", "C"],
              ["policy", "Apólice"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={cn(
                "h-7 rounded-lg px-2.5 text-[10.5px] font-medium transition",
                filter === value
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      {data.length === 0 ? (
        <EmptyChart text="Sem emissões no período selecionado." />
      ) : (
        <div className="h-[330px] w-full min-w-0 sm:h-[390px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 30, right: 22, left: 0, bottom: 8 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis {...chartXAxisProps} dataKey="label" />
              <YAxis {...chartYAxisProps} />
              <Tooltip {...tooltipProps} />
              <Legend
                wrapperStyle={{ fontSize: 11, paddingTop: 14 }}
                iconType="circle"
                iconSize={8}
              />
              {filter !== "all" ? (
                <Line
                  type="linear"
                  dataKey="trend"
                  name="Evolução"
                  stroke="var(--foreground)"
                  strokeWidth={2}
                  dot={{
                    fill: "var(--surface)",
                    stroke: "var(--foreground)",
                    strokeWidth: 2,
                    r: 3.5,
                  }}
                  activeDot={{ r: 5 }}
                  connectNulls
                />
              ) : null}
              {(filter === "all" || filter === "policy") && (
                <Bar dataKey="apolices" name="Apólice" fill="var(--primary)" radius={[4, 4, 0, 0]}>
                  <LabelList
                    dataKey="apolices"
                    position="top"
                    formatter={numberLabel}
                    fontSize={10}
                  />
                </Bar>
              )}
              {(filter === "all" || filter === "A") && (
                <Bar
                  dataKey="endossoAFatura"
                  name="A (Fatura)"
                  fill="var(--info)"
                  radius={filter === "A" ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                  stackId={filter === "A" ? "selected-a" : undefined}
                >
                  <LabelList
                    dataKey="endossoAFatura"
                    position="top"
                    formatter={numberLabel}
                    fontSize={10}
                  />
                </Bar>
              )}
              {(filter === "all" || filter === "A") && (
                <Bar
                  dataKey="endossoACorrecao"
                  name="A (Correção)"
                  fill="var(--destructive)"
                  radius={[4, 4, 0, 0]}
                  stackId={filter === "A" ? "selected-a" : undefined}
                >
                  <LabelList
                    dataKey="endossoACorrecao"
                    position="top"
                    formatter={numberLabel}
                    fontSize={10}
                  />
                </Bar>
              )}
              {(filter === "all" || filter === "C") && (
                <Bar dataKey="endossoC" name="C" fill="var(--warning)" radius={[4, 4, 0, 0]}>
                  <LabelList
                    dataKey="endossoC"
                    position="top"
                    formatter={numberLabel}
                    fontSize={10}
                  />
                </Bar>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </AnalyticsCard>
  );
}

function BeneficiaryRelationsChart({
  aggregates,
  ...selection
}: { aggregates: AnalyticsAggregates } & ContractScopeProps) {
  const scope = useContractScope("beneficiaries", selection);
  return (
    <AnalyticsCard
      title="Relações de beneficiários"
      actions={<ContractScopeFilter {...scope} />}
    >
      <BeneficiaryRelationsPanel
        aggregates={aggregates.beneficiaryRelationsByState}
        capital={aggregates.beneficiaryCapitalByState}
        referenceDate={aggregates.financialHealth.referenceDate}
        states={scope.states}
      />
    </AnalyticsCard>
  );
}

function ProfessionsChart({
  aggregates, bounds, periodControl, ...selection
}: { aggregates: AnalyticsAggregates; bounds: AnalyticsRangeBounds; periodControl?: PanelPeriodControl } & ContractScopeProps) {
  const scope = useContractScope("professions", selection);
  const actions = (
    <div className="flex flex-wrap gap-2">
      <ContractScopeFilter {...scope} />
      {periodControl && <PeriodFilter period={periodControl} />}
    </div>
  );
  return (
    <AnalyticsCard
      title="Distribuição de profissões"
      subtitle="Uma ocupação por segurado no recorte da carteira atual."
      actions={actions}
      className="shadow-none"
    >
      {aggregates.portfolioProfile
        ? <PortfolioProfessionsPanel profile={aggregates.portfolioProfile} states={scope.states} settingsKey={scope.settingsKey} bounds={bounds} thresholdDays={aggregates.financialHealth.thresholdDays} />
        : <EmptyChart text="Perfil profissional ainda indisponível." />}
    </AnalyticsCard>
  );
}

function GeographyChart({ aggregates, ...selection }: { aggregates: AnalyticsAggregates } & ContractScopeProps) {
  const scope = useContractScope("geography", selection);
  return (
    <AnalyticsCard title="Inteligência Geográfica" actions={<ContractScopeFilter {...scope} />} className="shadow-none">
      <Suspense fallback={<EmptyChart text="Carregando mapa…" />}>
        <GeographicIntelligence
          aggregates={aggregates.geography}
          contractStates={scope.states}
          portfolioCount={aggregates.geography?.referenceDate === aggregates.financialHealth.referenceDate
            ? scopePortfolioStatus(aggregates.portfolioStatus, scope.states).totalPolicies
            : null}
        />
      </Suspense>
    </AnalyticsCard>
  );
}

export function RepasseChart({
  aggregates,
  bounds,
}: {
  aggregates: AnalyticsAggregates;
  bounds: AnalyticsRangeBounds;
}) {
  const repasse = aggregates.repasseByMonth.filter((row) => monthInRange(row.month, bounds));
  const totals = repasse.reduce(
    (accumulator, row) => ({
      carregamentoExcelsior: accumulator.carregamentoExcelsior + row.carregamentoExcelsior,
      premioDireto: accumulator.premioDireto + row.premioDireto,
      pisCofins: accumulator.pisCofins + row.pisCofins,
      excelsiorLiquido: accumulator.excelsiorLiquido + row.excelsiorLiquido,
      bruto: accumulator.bruto + row.bruto,
      premioTotalPago: accumulator.premioTotalPago + row.premioTotalPago,
    }),
    {
      carregamentoExcelsior: 0,
      premioDireto: 0,
      pisCofins: 0,
      excelsiorLiquido: 0,
      bruto: 0,
      premioTotalPago: 0,
    },
  );
  const average = repasse.length > 0 ? totals.excelsiorLiquido / repasse.length : 0;
  const peak = repasse.reduce(
    (maximum, row) =>
      Math.max(maximum, row.carregamentoExcelsior + row.premioDireto, row.excelsiorLiquido),
    0,
  );
  const repasseMax = peak === 0 ? 1_000 : Math.ceil((peak * 1.12) / 500) * 500;

  return (
    <AnalyticsCard
      title="Repasse Excelsior mês a mês (USD)"
      subtitle="Mesma competência, fonte monetária e arredondamento do Mapa de Repasses: data_quitacao + valor_total das parcelas com quitação total."
    >
      {repasse.length === 0 ? (
        <EmptyChart text="Sem parcelas com quitação total sincronizadas." />
      ) : (
        <div className="min-w-0">
          <div className="mb-4 grid gap-2 sm:grid-cols-3">
            <RevenueSummary
              label="Repasse no período"
              value={formatUSD(totals.excelsiorLiquido, { maximumFractionDigits: 2 })}
            />
            <RevenueSummary
              label="Média mensal"
              value={formatUSD(average, { maximumFractionDigits: 2 })}
            />
            <RevenueSummary
              label="Prêmio total pago"
              value={formatUSD(totals.premioTotalPago, { maximumFractionDigits: 2 })}
            />
          </div>
          <div className="h-[330px] w-full min-w-0 sm:h-[390px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={repasse} margin={{ top: 36, right: 24, left: 8, bottom: 8 }}>
                <defs>
                  <linearGradient id="gCarregamento" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--primary)" stopOpacity={1} />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.65} />
                  </linearGradient>
                  <linearGradient id="gPremioDireto" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--success)" stopOpacity={1} />
                    <stop offset="100%" stopColor="var(--success)" stopOpacity={0.7} />
                  </linearGradient>
                  <linearGradient id="gLiquido" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="var(--info)" stopOpacity={1} />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity={1} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="var(--muted-foreground)"
                  fontSize={11}
                  tickMargin={10}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  stroke="var(--muted-foreground)"
                  fontSize={11}
                  tickFormatter={(value) => `$${formatCompact(Number(value))}`}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                  domain={[0, repasseMax]}
                  tickCount={6}
                  allowDecimals={false}
                />
                <Tooltip
                  {...tooltipProps}
                  cursor={{ fill: "var(--muted)", fillOpacity: 0.22 }}
                  content={<RepasseTooltip />}
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, paddingTop: 14 }}
                  iconType="circle"
                  iconSize={8}
                />
                <ReferenceLine
                  y={REPASSE_RULES.FIXO_SUPLEMENTAR_PISO}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="5 5"
                  strokeOpacity={0.7}
                  label={{
                    value: "Piso contratual",
                    position: "insideTopRight",
                    fill: "var(--muted-foreground)",
                    fontSize: 9,
                  }}
                />
                <Bar
                  dataKey="carregamentoExcelsior"
                  name="Carregamento (piso)"
                  stackId="rec"
                  fill="url(#gCarregamento)"
                  maxBarSize={44}
                  isAnimationActive
                  animationDuration={900}
                />
                <Bar
                  dataKey="premioDireto"
                  name="Prêmio Direto"
                  stackId="rec"
                  fill="url(#gPremioDireto)"
                  maxBarSize={44}
                  isAnimationActive
                  animationDuration={900}
                />
                <Bar
                  dataKey="pisCofins"
                  name="PIS/COFINS do repasse"
                  stackId="rec"
                  fill="var(--warning)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                  isAnimationActive
                  animationDuration={900}
                />
                <Line
                  type="monotone"
                  dataKey="excelsiorLiquido"
                  name="Total do Repasse à Excelsior"
                  stroke="url(#gLiquido)"
                  strokeWidth={3}
                  dot={{
                    fill: "var(--info)",
                    r: 4,
                    strokeWidth: 2,
                    stroke: "var(--surface)",
                  }}
                  activeDot={{ r: 7 }}
                  isAnimationActive
                  animationDuration={1200}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </AnalyticsCard>
  );
}

function RepasseTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: Record<string, number> & { label: string } }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const data = payload[0].payload;
  const row = (label: string, value: number, tone?: string) => (
    <div className="flex items-center justify-between gap-6 text-[11px]">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("font-mono tabular-nums", tone ?? "text-foreground")}>
        {formatUSD(value, { maximumFractionDigits: 2 })}
      </span>
    </div>
  );
  return (
    <div className="min-w-[250px] rounded-2xl border border-border bg-surface/95 p-3.5 shadow-elevated backdrop-blur">
      <div className="flex items-start justify-between gap-4 border-b border-border/70 pb-2.5">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {data.label}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">Repasse Excelsior</div>
        </div>
        <div className="font-mono text-[14px] font-semibold tabular-nums text-info">
          {formatUSD(data.excelsiorLiquido, { maximumFractionDigits: 2 })}
        </div>
      </div>
      <div className="mt-2.5 space-y-1.5">
        {row("Prêmio total pago", data.premioTotalPago)}
        {data.premioRetidoCorretores > 0
          ? row("Corretagem identificada", data.premioRetidoCorretores, "text-muted-foreground")
          : null}
        <div className="my-2 h-px bg-border/70" />
        {row("Carregamento", data.carregamentoExcelsior, "text-primary")}
        {row("Prêmio direto", data.premioDireto, "text-success")}
        {row("PIS/COFINS", data.pisCofins, "text-warning")}
      </div>
    </div>
  );
}

export function AnalyticsChartView({
  id,
  aggregates,
  recurrence,
  recurrenceMonth,
  onRecurrenceMonthChange,
  bounds,
  loadingRecurrence,
  periodControl,
  monthControl,
  paymentTimeOptions,
  onPaymentTimeOptionsChange,
  ...contractScope
}: {
  id: AnalyticsChartId;
  aggregates: AnalyticsAggregates;
  recurrence: RecurrenceKpi | null;
  recurrenceMonth: string;
  onRecurrenceMonthChange?: (month: string) => void;
  bounds: AnalyticsRangeBounds;
  loadingRecurrence?: boolean;
  periodControl?: PanelPeriodControl;
  monthControl?: ReactNode;
  paymentTimeOptions?: PaymentTimeOptions;
  onPaymentTimeOptionsChange?: (options: PaymentTimeOptions) => void;
} & ContractScopeProps) {
  switch (id) {
    case "portfolioStatus":
      return <PortfolioStatusPanel aggregates={aggregates} {...contractScope} />;
    case "ageDistribution":
      return <PolicyAgeHistogram aggregates={aggregates} {...contractScope} />;
    case "professions":
      return <ProfessionsChart aggregates={aggregates} bounds={bounds} periodControl={periodControl} {...contractScope} />;
    case "beneficiaries":
      return <BeneficiaryRelationsChart aggregates={aggregates} {...contractScope} />;
    case "geography":
      return <GeographyChart aggregates={aggregates} {...contractScope} />;
    case "coveragePremium":
      return (
        <CoveragePremiumChart
          aggregates={aggregates}
          bounds={bounds}
          periodControl={periodControl}
          {...contractScope}
        />
      );
    case "portfolioHistory":
    case "delinquencyHistory":
      return (
        <AnalyticsCard
          title={id === "portfolioHistory" ? "Evolução da carteira ativa" : "Evolução da inadimplência"}
          className="shadow-none"
        >
          <PortfolioHistoryPanel delinquency={id === "delinquencyHistory"} bounds={bounds} />
        </AnalyticsCard>
      );
    case "financialHealth":
      return <FinancialHealthPanel aggregates={aggregates} />;
    case "ltv": {
      const payments = aggregates.financialEvidence?.insuredPayments;
      return <AnalyticsCard title="LTV dos segurados" subtitle="Prêmio bruto acumulado efetivamente pago em USD.">
        {payments ? <InsuredLtvContent ltv={payments.ltv} /> : <EmptyChart text="LTV indisponível." />}
      </AnalyticsCard>;
    }
    case "retention":
      return <AnalyticsCard title="Retenção, cancelamentos e churn" subtitle="Risco atual do vínculo por segurado.">
        {aggregates.insuredRisk ? <InsuredRiskContent risk={aggregates.insuredRisk} referenceDate={aggregates.financialHealth.referenceDate} /> : <EmptyChart text="Risco de vínculo indisponível." />}
      </AnalyticsCard>;
    case "cohorts": {
      const payments = aggregates.financialEvidence?.insuredPayments;
      return <AnalyticsCard title="Coortes de aquisição" subtitle="Primeiro pagamento conciliado no histórico disponível."
        actions={periodControl && <PeriodFilter period={periodControl} />}>
        {payments ? <InsuredCohortsContent acquisitions={payments.acquisitions} referenceDate={aggregates.financialHealth.referenceDate} {...bounds} /> : <EmptyChart text="Coortes indisponíveis." />}
      </AnalyticsCard>;
    }
    case "collection":
    case "collectionAging":
      return <DocumentaryCollectionChart id={id} aggregates={aggregates} bounds={bounds} />;
    case "paymentTime":
      return <PaymentTimeChart aggregates={aggregates} bounds={bounds} periodControl={periodControl}
        options={paymentTimeOptions ?? normalizePaymentTimeOptions(null)} onChange={onPaymentTimeOptionsChange} />;
    case "cashForecast":
      return (
        <AnalyticsCard
          title="Previsão e recebimentos"
          subtitle="Acompanhe o fechamento projetado e o caixa confirmado, em USD."
          className="shadow-none"
          actions={aggregates.receiptCaptureAvailable &&
            !aggregates.receiptComparison?.some(({ month, initial }) =>
              initial && month === aggregates.financialEvidence?.asOf.slice(0, 7),
            ) && <ReceiptForecastCaptureAction />}
        >
          {aggregates.receiptComparison && aggregates.financialEvidence && (
            <ReceiptComparisonPanel rows={aggregates.receiptComparison} referenceDate={aggregates.financialEvidence.asOf} />
          )}
          {aggregates.financialEvidence ? (
            <details className="analytics-forecast-details">
              <summary>Recebimentos e previsão por vencimento</summary>
              <FinancialEvidencePanel data={aggregates.financialEvidence} bounds={bounds} />
            </details>
          ) : <EmptyChart text="Conciliação ainda indisponível." />}
        </AnalyticsCard>
      );
    case "repasse":
      return <RepasseChart aggregates={aggregates} bounds={bounds} />;
    case "recurrence":
      if (aggregates.observedIssuances) {
        const [year, month] = recurrenceMonth.split("-").map(Number);
        const monthly = {
          from: `${recurrenceMonth}-01`,
          to: new Date(Date.UTC(year!, month!, 0)).toISOString().slice(0, 10),
        };
        const monthAction = monthControl ?? (onRecurrenceMonthChange && (
          <label className="grid gap-2 text-xs font-medium">
            Mês da auditoria
            <input className="min-h-11 rounded-md border border-border bg-surface px-2"
              type="month" value={recurrenceMonth}
              onChange={(event) => event.target.value && onRecurrenceMonthChange(event.target.value)} />
          </label>
        ));
        return <AnalyticsCard title="Reincidências por tipo de erro" actions={monthAction} className="shadow-none">
          <OperationalRecurrencePanel bounds={monthly} />
        </AnalyticsCard>;
      }
      return (
        <RecurrencePanel
          recurrence={recurrence}
          month={recurrenceMonth}
          onMonthChange={onRecurrenceMonthChange}
          loading={loadingRecurrence}
          monthControl={monthControl}
        />
      );
    case "inconsistencyRate":
      return <AnalyticsCard title="Taxa de Inconsistências" className="shadow-none">
        <InconsistencyRatePanel bounds={bounds} />
      </AnalyticsCard>;
    case "corrections":
      return aggregates.observedIssuances
        ? <AnalyticsCard title="Endossos de correção por apólice" className="shadow-none"><OperationalCorrectionHistogram aggregates={aggregates} bounds={bounds} /></AnalyticsCard>
        : <CorrectionHistogram aggregates={aggregates} bounds={bounds} />;
    case "issuances":
      return aggregates.observedIssuances
        ? <AnalyticsCard title="Emissões por mês e por tipo" className="shadow-none"><OperationalIssuanceChart aggregates={aggregates} bounds={bounds} /></AnalyticsCard>
        : <IssuancesChart aggregates={aggregates} bounds={bounds} />;
  }
}

function PaymentTimeChart({ aggregates, bounds, periodControl, options, onChange }: {
  aggregates: AnalyticsAggregates;
  bounds: AnalyticsRangeBounds;
  periodControl?: PanelPeriodControl;
  options: PaymentTimeOptions;
  onChange?: (options: PaymentTimeOptions) => void;
}) {
  const [perspective, cadence] = paymentTimeScope(options);
  const periodLabel = periodControl ? formatPanelPeriod(periodControl.value, periodControl.own) : null;
  const scope = [perspective, cadence, ...(periodLabel ? [periodLabel] : [])];
  const series = aggregates.financialEvidence?.paymentTime;
  const { from, to } = bounds;
  const data = useMemo(() => derivePaymentTime(series ?? {
    asOf: aggregates.financialHealth.referenceDate, days: [], undated: [],
  }, { ...options, from, to }), [series, aggregates.financialHealth.referenceDate, options, from, to]);

  return <AnalyticsCard title="Tempo médio para pagamento" subtitle="Da emissão comprovada à quitação, em dias."
    actions={<ContextualFilters label="Filtros do TMP" summary={scope.join(" · ")}>
      <label className="grid min-w-0 gap-2 text-sm font-medium">
        Perspectiva
        <select value={options.perspective} className="min-h-11 w-full rounded-md border border-border bg-surface px-2 text-sm"
          onChange={event => onChange?.(normalizePaymentTimeOptions({ ...options, perspective: event.currentTarget.value }))}>
          {Object.entries(PAYMENT_TIME_PERSPECTIVES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-2 text-sm font-medium">
        Periodicidade do seguro
        <select value={options.cadence} className="min-h-11 w-full rounded-md border border-border bg-surface px-2 text-sm"
          onChange={event => onChange?.(normalizePaymentTimeOptions({ ...options, cadence: event.currentTarget.value }))}>
          {Object.entries(PAYMENT_TIME_CADENCES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {periodControl && <PanelPeriodFields period={periodControl} />}
      <button type="button" className="min-h-11 text-xs font-medium text-primary"
        onClick={() => onChange?.(normalizePaymentTimeOptions(null))}>Restaurar perspectiva e periodicidade</button>
    </ContextualFilters>}>
    <PaymentTimePanel data={data} scope={scope} />
  </AnalyticsCard>;
}
