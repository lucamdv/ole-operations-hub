import { ChevronLeft, ChevronRight, Maximize, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { CompareChartsDialog } from "@/components/analytics/compare-dialog";
import { AnalyticsOverview } from "@/components/analytics/analytics-overview";
import {
  AnalyticsLayoutControl,
  AnalyticsPresentationControl,
} from "@/components/analytics/layout-controls";
import { AnalyticsPanelTools } from "@/components/analytics/panel-tools";
import {
  ContextualFilters,
  PeriodFilter,
  type PanelPeriodControl,
} from "@/components/analytics/contextual-filters";
import { ANALYTICS_CATALOG, AnalyticsChartView } from "@/components/analytics/dashboard-charts";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatRangeBadge, resolveRange } from "@/lib/analytics/date-filter";
import {
  ANALYTICS_MODULES,
  ANALYTICS_TABS,
  supportsPeriodOverride,
  type AnalyticsChartId,
  type AnalyticsTab,
  type RangeModule,
} from "@/lib/analytics/module-config";
import {
  isAnalyticsMonth,
  panelRange,
  type AnalyticsPeriods,
} from "@/lib/analytics/period-preferences";
import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import { useAnalyticsLayout } from "@/hooks/use-analytics-layout";
import { usePaymentTimeOptions } from "@/hooks/use-payment-time-options";
import { paymentTimeScope } from "@/lib/analytics/payment-time";
import { formatInt } from "@/lib/format";
import type { RecurrenceKpi } from "@/lib/kpis/derive";
import { cn } from "@/lib/utils";
import { analyticsUsd } from "./analytics-format";
import "./analytics-workspace.css";

const periodLabels = {
  issuance: "Período de emissão",
  coverageStart: "Início da vigência",
  correction: "Período das correções",
  settlement: "Período de quitação",
  due: "Período de vencimento",
  audit: "Período da auditoria",
  position: "Data da posição",
} as const;

const timeFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Fortaleza",
});

export function AnalyticsDashboard({
  aggregates,
  periods,
  setPeriods,
  recurrence,
  recurrenceMonth,
  loadingRecurrence,
  refreshing,
  lastUpdatedAt,
  refreshError,
  onRefresh,
}: {
  aggregates: AnalyticsAggregates;
  periods: AnalyticsPeriods;
  setPeriods: (periods: AnalyticsPeriods) => void;
  recurrence: RecurrenceKpi | null;
  recurrenceMonth: string;
  loadingRecurrence: boolean;
  refreshing: boolean;
  lastUpdatedAt?: number;
  refreshError?: boolean;
  onRefresh?: () => void;
}) {
  const [tab, setTab] = useState<AnalyticsTab>("overview");
  const { layout, setLayout } = useAnalyticsLayout();
  const { options: paymentTimeOptions, setOptions: setPaymentTimeOptions } = usePaymentTimeOptions();
  const [view, setView] = useState<{
    ids: AnalyticsChartId[];
    index: number;
    presentation: boolean;
  }>();
  const workspace = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const returnFocusSelector = useRef<string | null>(null);
  const dashboardScroll = useRef(0);
  const focusedId = view?.ids[view.index];
  const expanded = Boolean(focusedId);
  const visibleIds = layout.order.filter(
    (id) => !layout.hidden.includes(id) && ANALYTICS_MODULES[id].tab === tab,
  );
  const referenceDate = aggregates.financialHealth.referenceDate;
  const shownDate = referenceDate ? referenceDate.split("-").reverse().join("/") : null;
  const monthCash = aggregates.receiptComparison?.find(({ month }) => month === referenceDate.slice(0, 7));
  const sections = {
    financial: {
      title: "Recebimentos e cobrança",
      description: "Acompanhe o caixa e encontre os pagamentos que pedem atenção.",
      figures: [
        ["Recebido no mês", monthCash?.realized ? analyticsUsd(monthCash.realized.usdCents / 100) : "—"],
        ["Em atraso", formatInt(aggregates.financialHealth.lateContracts)],
        ["Inadimplentes", formatInt(aggregates.financialHealth.delinquentContracts)],
      ],
    },
    portfolio: {
      title: "Saúde e perfil da carteira",
      description: "Entenda a composição das apólices e acompanhe a evolução da base.",
      figures: [
        ["Apólices ativas", formatInt(aggregates.portfolioStatus.activePolicies)],
        ["Suspensas", formatInt(aggregates.portfolioStatus.suspendedPolicies)],
        ["Canceladas", formatInt(aggregates.portfolioStatus.cancelledPolicies)],
      ],
    },
    operational: {
      title: "Qualidade da operação",
      description: "Acompanhe auditorias, emissões e correções.",
      figures: [
        ["Auditorias no mês", recurrence ? formatInt(recurrence.runs) : "—"],
        ["Erros recorrentes", recurrence ? formatInt(recurrence.total) : "—"],
      ],
    },
  };

  useEffect(() => {
    if (!expanded) return;
    const scroller = workspace.current?.closest<HTMLElement>("[data-app-scroll]") ?? document.body;
    const previousOverflow = scroller.style.overflowY;
    scroller.style.overflowY = "hidden";
    return () => {
      scroller.style.overflowY = previousOverflow;
      scroller.scrollTop = dashboardScroll.current;
    };
  }, [expanded]);

  useEffect(() => {
    if (!focusedId && !returnFocusSelector.current) return;
    const frame = requestAnimationFrame(() => {
      if (focusedId) {
        closeButton.current?.focus({ preventScroll: true });
      } else if (returnFocusSelector.current) {
        workspace.current?.querySelector<HTMLElement>(returnFocusSelector.current)?.focus({ preventScroll: true });
        returnFocusSelector.current = null;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focusedId]);

  function openView(ids: AnalyticsChartId[], presentation: boolean) {
    dashboardScroll.current = workspace.current?.closest<HTMLElement>("[data-app-scroll]")?.scrollTop ?? 0;
    returnFocusSelector.current = presentation ? "[data-analytics-presentation]"
      : `[data-analytics-panel="${ids[0]}"] [data-analytics-expand]`;
    setView({ ids, index: 0, presentation });
  }

  function closeView() {
    setView(undefined);
    if (document.fullscreenElement === document.documentElement)
      void document.exitFullscreen?.().catch(() => undefined);
  }

  function keepFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      (event.target instanceof Element && !event.currentTarget.contains(event.target))
    )
      return;
    if (event.key === "Escape") {
      event.stopPropagation();
      closeView();
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], summary, [tabindex='0']",
      ),
    ).filter((element) => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first && last) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last && first) {
      event.preventDefault();
      first.focus();
    }
  }

  function findPanel(id: AnalyticsChartId) {
    return (
      workspace.current?.querySelector<HTMLElement>(
        `[data-analytics-panel="${id}"] [data-export="chart"]`,
      ) ?? null
    );
  }

  function scopeLabel(id: AnalyticsChartId) {
    if (supportsPeriodOverride(id)) {
      const label = `${periodLabels[ANALYTICS_MODULES[id].period]} · ${formatRangeBadge(panelRange(periods, id)) ?? "Todo o período"}`;
      return id === "paymentTime" ? [...paymentTimeScope(paymentTimeOptions), label].join(" · ") : label;
    }
    if (ANALYTICS_MODULES[id].period === "auditMonth")
      return `Mês da auditoria · ${recurrenceMonth}`;
    return shownDate ? `Posição em ${shownDate}` : null;
  }

  async function report(ids: AnalyticsChartId[]) {
    const panels = ids.flatMap((id) => {
      const element = findPanel(id);
      return element ? [{ element, scope: scopeLabel(id) }] : [];
    });
    if (!panels.length) return;
    try {
      const { exportChartsPdf } = await import("@/lib/analytics/export-charts");
      await exportChartsPdf(
        panels.map(({ element }) => element),
        null,
        panels.map(({ scope }) => scope),
      );
    } catch {
      toast.error("Falha ao gerar o relatório.");
    }
  }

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
    <div
      ref={workspace}
      className="analytics-workspace mx-auto w-full"
      data-analytics-area={tab}
      data-expanded={expanded || undefined}
    >
      <header
        className={cn("analytics-masthead", expanded && "hidden")}
      >
        <h1>Analytics</h1>
        <div className="analytics-commands analytics-glass flex items-center">
          {onRefresh && (
            <Button
              variant="ghost"
              className="analytics-command min-h-11"
              title="Atualizar dados"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw aria-hidden="true" className={cn("size-4", refreshing && "motion-safe:animate-spin")} />
              <span className="analytics-command-label">Atualizar dados</span>
            </Button>
          )}
          <AnalyticsLayoutControl layout={layout} onChange={setLayout} />
          {tab !== "overview" && (
            <AnalyticsPresentationControl
              ids={visibleIds}
              onStart={(ids) => openView(ids, true)}
              onReport={(ids) => void report(ids)}
            />
          )}
          <CompareChartsDialog aggregates={aggregates} recurrence={recurrence} recurrenceMonth={recurrenceMonth} />
        </div>
        {refreshing || lastUpdatedAt || refreshError ? (
          <p className="analytics-update-status" role="status">
            {refreshing ? "Atualizando dados…" : lastUpdatedAt ? `Atualizado em ${timeFormat.format(lastUpdatedAt)}.` : null}
            {refreshError && !refreshing && " Falha na última atualização."}
          </p>
        ) : null}
      </header>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as AnalyticsTab)}
        className="min-w-0"
      >
        <div className={cn("analytics-navigation analytics-glass", expanded && "hidden")}>
          <TabsList
            aria-label="Áreas de Analytics"
            className="analytics-tabs grid h-auto w-full grid-cols-4"
          >
            {ANALYTICS_TABS.map(({ id, label }) => (
              <TabsTrigger key={id} value={id} className="min-h-11">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {!expanded && (tab === "financial" || tab === "operational") && (
          <div className="analytics-global-period">
            <PeriodFilter
              period={{
                value: periods.global,
                label: "Período geral",
                description: "Aplica-se aos painéis que seguem o período geral.",
                own: false,
                onChange: (global) => setPeriods({ ...periods, global }),
              }}
            />
          </div>
        )}

        <TabsContent value="overview" className="analytics-tab-body">
          <AnalyticsOverview aggregates={aggregates} onNavigate={setTab} />
        </TabsContent>

        {ANALYTICS_TABS.map(({ id: area }) => area === "overview" ? null : (
          <TabsContent
            key={area}
            value={area}
            className="analytics-tab-body analytics-detail-body"
          >
            {!expanded && (
              <section className="analytics-area-lead" aria-label={sections[area].title}>
                <div>
                  <h2>{sections[area].title}</h2>
                  <p>{sections[area].description}</p>
                </div>
                <dl>
                  {sections[area].figures.map(([label, amount]) => (
                    <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>
                  ))}
                </dl>
              </section>
            )}
            <div className="analytics-panel-grid">
              {visibleIds.length === 0 && tab === area && (
                <p className="analytics-empty analytics-panels-hidden">
                  Os painéis desta área estão ocultos. Use Personalizar para exibi-los.
                </p>
              )}
              {layout.order
                .filter((id) => !layout.hidden.includes(id) && ANALYTICS_MODULES[id].tab === area)
                .map((id) => {
                  const definition = ANALYTICS_MODULES[id];
                  const period = supportsPeriodOverride(id) ? periodControl(id) : undefined;
                  const externalPeriod = period && !definition.contract && id !== "paymentTime" ? period : undefined;
                  const current = focusedId === id;
                  const title = ANALYTICS_CATALOG.find((item) => item.id === id)!.title;
                  return (
                    <div
                      key={id}
                      data-analytics-panel={id}
                      role={current ? "dialog" : undefined}
                      aria-modal={current || undefined}
                      aria-label={current ? title : undefined}
                      onKeyDown={current ? keepFocus : undefined}
                      className={cn(
                        "min-w-0",
                        externalPeriod && "grid grid-rows-[auto_1fr]",
                        expanded && !current && "hidden",
                        current &&
                          "fixed inset-0 z-40 mx-0 block overflow-x-hidden overflow-y-auto overscroll-y-contain bg-background px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(.75rem,env(safe-area-inset-top))] sm:px-6",
                      )}
                    >
                      {current && (
                        <div className="analytics-expansion-tools sticky top-0 z-10 -mx-1 mb-2 flex flex-wrap items-center justify-between gap-2 px-1 py-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button ref={closeButton} variant="outline" onClick={closeView}>
                              <X aria-hidden="true" className="size-4" /> Fechar
                            </Button>
                            <Button
                              variant="ghost"
                              className="size-11 p-0"
                              aria-label="Tela cheia"
                              title="Tela cheia"
                              onClick={() => {
                                if (document.fullscreenElement)
                                  void document.exitFullscreen?.().catch(() => undefined);
                                else
                                  void document.documentElement
                                    .requestFullscreen?.()
                                    .catch(() => undefined);
                              }}
                            >
                              <Maximize aria-hidden="true" className="size-4" />
                            </Button>
                          </div>
                          {view?.presentation && (
                            <div className="flex items-center gap-2">
                              <Button
                                variant="ghost"
                                className="size-11 p-0"
                                aria-label="Gráfico anterior"
                                disabled={view.index === 0}
                                onClick={() => setView({ ...view, index: view.index - 1 })}
                              >
                                <ChevronLeft aria-hidden="true" className="size-4" />
                              </Button>
                              <span className="text-xs tabular-nums" aria-live="polite">
                                {view.index + 1} de {view.ids.length}
                              </span>
                              <Button
                                variant="ghost"
                                className="size-11 p-0"
                                aria-label="Próximo gráfico"
                                disabled={view.index >= view.ids.length - 1}
                                onClick={() => setView({ ...view, index: view.index + 1 })}
                              >
                                <ChevronRight aria-hidden="true" className="size-4" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                      {id === "repasse" ? (
                        externalPeriod && (
                          <div className="mb-2 flex justify-end">
                            <PeriodFilter period={externalPeriod} />
                          </div>
                        )
                      ) : (
                        <div className="analytics-chart-tools mb-1 flex flex-wrap items-center justify-end gap-1">
                          {externalPeriod && <PeriodFilter period={externalPeriod} />}
                          <AnalyticsPanelTools
                            title={title}
                            findPanel={() => findPanel(id)}
                            visualScope={scopeLabel(id)}
                            onExpand={current ? undefined : () => openView([id], false)}
                          />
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
                        paymentTimeOptions={id === "paymentTime" ? paymentTimeOptions : undefined}
                        onPaymentTimeOptionsChange={id === "paymentTime" ? setPaymentTimeOptions : undefined}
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
