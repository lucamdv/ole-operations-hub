import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { CompareChartsDialog } from "@/components/analytics/compare-dialog";
import {
  ContextualFilters,
  PeriodFilter,
  type PanelPeriodControl,
} from "@/components/analytics/contextual-filters";
import { AnalyticsChartView } from "@/components/analytics/dashboard-charts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { resolveRange } from "@/lib/analytics/date-filter";
import {
  ANALYTICS_CHART_IDS,
  ANALYTICS_MODULES,
  ANALYTICS_TABS,
  supportsPeriodOverride,
  type AnalyticsTab,
  type RangeModule,
} from "@/lib/analytics/module-config";
import {
  isAnalyticsMonth,
  panelRange,
  type AnalyticsPeriods,
} from "@/lib/analytics/period-preferences";
import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import { formatInt } from "@/lib/format";
import type { RecurrenceKpi } from "@/lib/kpis/derive";
import { cn } from "@/lib/utils";

const periodLabels = {
  issuance: "Período de emissão",
  coverageStart: "Início da vigência",
  correction: "Período das correções",
  settlement: "Período de quitação",
  due: "Período de vencimento",
} as const;

export function AnalyticsDashboard({
  aggregates,
  periods,
  setPeriods,
  recurrence,
  recurrenceMonth,
  loadingRecurrence,
  refreshing,
}: {
  aggregates: AnalyticsAggregates;
  periods: AnalyticsPeriods;
  setPeriods: (periods: AnalyticsPeriods) => void;
  recurrence: RecurrenceKpi | null;
  recurrenceMonth: string;
  loadingRecurrence: boolean;
  refreshing: boolean;
}) {
  const [tab, setTab] = useState<AnalyticsTab>("overview");
  const referenceDate = aggregates.financialHealth.referenceDate;
  const shownDate = referenceDate ? referenceDate.split("-").reverse().join("/") : null;

  function periodControl(id: RangeModule): PanelPeriodControl {
    return {
      value: panelRange(periods, id),
      label: periodLabels[ANALYTICS_MODULES[id].period],
      own: periods.local[id] !== undefined,
      onChange: (value) => setPeriods({ ...periods, local: { ...periods.local, [id]: value } }),
      onUseGlobal: () => {
        const local = { ...periods.local };
        delete local[id];
        setPeriods({ ...periods, local });
      },
    };
  }

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title">Analytics</h1>
          <p className="page-subtitle">Carteira, resultados financeiros e operação.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {refreshing && (
            <span
              role="status"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground"
            >
              <RefreshCw aria-hidden="true" className="size-3 motion-safe:animate-spin" />{" "}
              Atualizando
            </span>
          )}
          <CompareChartsDialog />
        </div>
      </header>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as AnalyticsTab)}
        className="min-w-0"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <TabsList
            aria-label="Áreas de Analytics"
            className="grid h-auto w-full grid-cols-2 gap-1 sm:w-auto sm:grid-cols-4"
          >
            {ANALYTICS_TABS.map(({ id, label }) => (
              <TabsTrigger key={id} value={id} className="min-h-11 px-3 text-xs sm:text-sm">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {(tab === "financial" || tab === "operational") && (
            <PeriodFilter
              period={{
                value: periods.global,
                label: "Período geral",
                description: "Vale para os painéis com janela de datas que usam o período geral.",
                own: false,
                onChange: (global) => setPeriods({ ...periods, global }),
              }}
            />
          )}
        </div>

        <TabsContent value="overview" className="mt-4">
          <section className="panel p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">Carteira ativa</h2>
              {shownDate && <p className="text-xs text-muted-foreground">Posição em {shownDate}</p>}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: "Apólices ativas", value: aggregates.portfolioStatus.activePolicies },
                { label: "Em conformidade", value: aggregates.financialHealth.compliantContracts },
                { label: "Em atraso", value: aggregates.financialHealth.lateContracts },
                { label: "Inadimplentes", value: aggregates.financialHealth.delinquentContracts },
              ].map(({ label, value }) => (
                <div key={label} className="border-t border-border pt-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">{formatInt(value)}</dd>
                </div>
              ))}
            </dl>
          </section>
        </TabsContent>

        {ANALYTICS_TABS.filter(({ id }) => id !== "overview").map(({ id: area }) => (
          <TabsContent
            key={area}
            value={area}
            className="mt-4 rounded-3xl border border-border bg-surface-2/25 p-3 sm:p-5"
          >
            <div className="grid min-w-0 gap-4 xl:grid-cols-2">
              {ANALYTICS_CHART_IDS.filter((id) => ANALYTICS_MODULES[id].tab === area).map((id) => {
                const definition = ANALYTICS_MODULES[id];
                const period = supportsPeriodOverride(id) ? periodControl(id) : undefined;
                const externalPeriod = period && !definition.contract ? period : undefined;
                return (
                  <div
                    key={id}
                    className={cn(
                      "min-w-0",
                      definition.width === "full" && "xl:col-span-2",
                      externalPeriod && "grid grid-rows-[auto_1fr]",
                    )}
                  >
                    {externalPeriod && (
                      <div className="mb-2 flex justify-end">
                        <PeriodFilter period={externalPeriod} />
                      </div>
                    )}
                    <AnalyticsChartView
                      id={id}
                      aggregates={aggregates}
                      recurrence={recurrence}
                      recurrenceMonth={recurrenceMonth}
                      loadingRecurrence={loadingRecurrence}
                      bounds={resolveRange(period?.value ?? periods.global)}
                      periodControl={period}
                      monthControl={
                        definition.period === "auditMonth" ? (
                          <ContextualFilters
                            label="Mês da auditoria"
                            summary={recurrenceMonth.split("-").reverse().join("/")}
                          >
                            <label className="grid gap-2 text-sm font-medium">
                              Mês de referência
                              <input
                                type="month"
                                value={recurrenceMonth}
                                className="min-h-11 min-w-0 rounded-md border border-border bg-surface px-2"
                                onChange={(event) => {
                                  const auditMonth = event.currentTarget.value;
                                  if (isAnalyticsMonth(auditMonth))
                                    setPeriods({ ...periods, auditMonth });
                                }}
                              />
                            </label>
                          </ContextualFilters>
                        ) : undefined
                      }
                    />
                  </div>
                );
              })}
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
