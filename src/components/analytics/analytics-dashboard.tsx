import { ChevronLeft, ChevronRight, Maximize, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { CompareChartsDialog } from "@/components/analytics/compare-dialog";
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
import { analyticsDataSignals } from "@/lib/analytics/data-signals";
import { useAnalyticsLayout } from "@/hooks/use-analytics-layout";
import { formatInt, formatUSD } from "@/lib/format";
import type { RecurrenceKpi } from "@/lib/kpis/derive";
import { cn } from "@/lib/utils";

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
  const [view, setView] = useState<{
    ids: AnalyticsChartId[];
    index: number;
    presentation: boolean;
  }>();
  const workspace = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const requestFocus = useRef<HTMLElement | null>(null);
  const focusedId = view?.ids[view.index];
  const expanded = Boolean(focusedId);
  const visibleIds = layout.order.filter(
    (id) => !layout.hidden.includes(id) && ANALYTICS_MODULES[id].tab === tab,
  );
  const referenceDate = aggregates.financialHealth.referenceDate;
  const shownDate = referenceDate ? referenceDate.split("-").reverse().join("/") : null;
  const signals = analyticsDataSignals(aggregates.financialEvidence);

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      requestFocus.current?.focus();
    };
  }, [expanded]);

  useEffect(() => {
    if (!focusedId) return;
    const frame = requestAnimationFrame(() => closeButton.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [focusedId]);

  function openView(ids: AnalyticsChartId[], presentation: boolean) {
    requestFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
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
      return `${periodLabels[ANALYTICS_MODULES[id].period]} · ${formatRangeBadge(panelRange(periods, id)) ?? "Todo o período"}`;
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
    <div ref={workspace} className="mx-auto w-full max-w-[1320px] space-y-5">
      <header
        className={cn("flex flex-wrap items-end justify-between gap-3", expanded && "hidden")}
      >
        <div className="min-w-0">
          <h1 className="page-title">Analytics</h1>
          <p className="page-subtitle">Carteira, resultados financeiros e operação.</p>
          {lastUpdatedAt ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Dados consultados em {timeFormat.format(lastUpdatedAt)}.
              {refreshError && " A última tentativa de atualização falhou."}
            </p>
          ) : null}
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
          {onRefresh && (
            <Button
              variant="outline"
              className="min-h-11"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw aria-hidden="true" className="size-4" /> Atualizar dados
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
          <CompareChartsDialog />
        </div>
      </header>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as AnalyticsTab)}
        className="min-w-0"
      >
        <div className={cn("flex flex-wrap items-end justify-between gap-3", expanded && "hidden")}>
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
          {signals.length > 0 && (
            <section
              aria-labelledby="analytics-signals"
              className="mt-4 rounded-2xl border border-border px-4 py-3 sm:px-5"
            >
              <h2 id="analytics-signals" className="text-sm font-semibold">
                Pontos para acompanhar
              </h2>
              <ul className="mt-2 divide-y divide-border text-sm">
                {signals.map((signal) => (
                  <li
                    key={signal.kind}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"
                  >
                    {signal.kind === "balance" ? (
                      <span>
                        {formatUSD(signal.usdCents / 100)} em saldo vencido recuperável em USD.
                        {signal.coverage === "partial" && " Cobertura parcial."}
                      </span>
                    ) : (
                      <span>
                        Conciliação do caixa com {formatInt(signal.unallocated)} sem competência
                        comprovada e {formatInt(signal.paymentIssues)} pendências em revisão.
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setTab("financial")}
                      className="min-h-11 text-xs font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Abrir Financeiro
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </TabsContent>

        {ANALYTICS_TABS.filter(({ id }) => id !== "overview").map(({ id: area }) => (
          <TabsContent
            key={area}
            value={area}
            className="mt-4 rounded-3xl border border-border bg-surface-2/25 p-3 sm:p-5"
          >
            <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-2">
              {visibleIds.length === 0 && tab === area && (
                <p className="rounded-lg p-4 text-sm text-muted-foreground">
                  Os painéis desta área estão ocultos. Use Personalizar para exibi-los.
                </p>
              )}
              {layout.order
                .filter((id) => !layout.hidden.includes(id) && ANALYTICS_MODULES[id].tab === area)
                .map((id) => {
                  const definition = ANALYTICS_MODULES[id];
                  const period = supportsPeriodOverride(id) ? periodControl(id) : undefined;
                  const externalPeriod = period && !definition.contract ? period : undefined;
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
                        definition.width === "full" && "xl:col-span-2",
                        externalPeriod && "grid grid-rows-[auto_1fr]",
                        expanded && !current && "hidden",
                        current &&
                          "fixed inset-0 z-40 mx-0 block overflow-y-auto bg-background px-3 pb-4 pt-[max(.75rem,env(safe-area-inset-top))] sm:px-6",
                      )}
                    >
                      {current && (
                        <div className="sticky top-0 z-10 -mx-1 mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background px-1 py-2">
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
                        <div className="mb-1 flex flex-wrap items-center justify-end gap-1">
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
