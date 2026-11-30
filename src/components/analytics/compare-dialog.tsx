import { Content } from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Check, GitCompareArrows, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ANALYTICS_CATALOG, ANALYTICS_CHART_DIRECTORY } from "./dashboard-charts";
import { ComparisonChartThumbnail } from "./comparison-chart-thumbnail";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { filterComparisonCharts, type ComparisonCategory } from "@/lib/analytics/comparison-picker";
import { readComparisonViews, type SavedComparisonView } from "@/lib/analytics/comparison-views";
import { ANALYTICS_TABS, type AnalyticsChartId } from "@/lib/analytics/module-config";
import type { PortfolioHistory } from "@/lib/analytics/portfolio-history";
import type { OperationalAuditReport } from "@/lib/analytics/operational-audit";
import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import type { RecurrenceKpi } from "@/lib/kpis/derive";
import "./compare-dialog.css";

const chartById = new Map(ANALYTICS_CHART_DIRECTORY.map((item) => [item.id, item]));
const chartTypes = [...new Set(ANALYTICS_CATALOG.map(({ chartType }) => chartType))];
const chartCategories = ANALYTICS_TABS.filter(({ id }) => id !== "overview");

export function CompareChartsDialog({ aggregates, recurrence, recurrenceMonth }: {
  aggregates: AnalyticsAggregates;
  recurrence: RecurrenceKpi | null;
  recurrenceMonth: string;
}) {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ComparisonCategory>("all");
  const [chartType, setChartType] = useState("all");
  const [selected, setSelected] = useState<AnalyticsChartId[]>([]);
  const [savedViews, setSavedViews] = useState<SavedComparisonView[]>([]);
  const results = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const selectedHeading = useRef<HTMLHeadingElement>(null);
  const countLabel = selected.length + (selected.length === 1 ? " selecionado" : " selecionados");

  const filtered = useMemo(() => filterComparisonCharts(ANALYTICS_CATALOG, { query, category, chartType }),
    [category, chartType, query]);
  const history = open
    ? client.getQueryData<PortfolioHistory>(["analytics", "portfolio-positions", user.id])
    : undefined;
  const [year, month] = recurrenceMonth.split("-").map(Number);
  const auditKey = ["analytics", "operationalAudit", user.id];
  const rateAudit = open ? client.getQueryData<OperationalAuditReport>(
    [...auditKey, { from: null, to: null, granularity: "month" }],
  )?.rate : undefined;
  const recurrenceAudit = open && year && month ? client.getQueryData<OperationalAuditReport>(
    [...auditKey, { from: recurrenceMonth + "-01", to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10), granularity: "month" }],
  )?.recurrence : undefined;

  useEffect(() => {
    if (open) setSavedViews(readComparisonViews());
  }, [open]);

  useEffect(() => {
    if (results.current) results.current.scrollTop = 0;
  }, [category, chartType, query]);

  function toggle(id: AnalyticsChartId) {
    setSelected((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]);
  }

  function showSelection() {
    if (results.current) results.current.scrollTop = 0;
    selectedHeading.current?.focus({ preventScroll: true });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="analytics-command min-h-11" title="Comparar gráficos">
          <GitCompareArrows aria-hidden="true" className="size-4" />
          <span className="analytics-command-label">Comparar gráficos</span>
        </Button>
      </DialogTrigger>
      <DialogPortal>
        <DialogOverlay className="comparison-dialog-backdrop" />
        <Content className="comparison-dialog" onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus({ preventScroll: true });
        }}>
          <header className="comparison-dialog-header">
            <div className="comparison-dialog-heading">
              <div>
                <DialogTitle ref={heading} tabIndex={-1}>Montar comparação</DialogTitle>
                <DialogDescription>Escolha os gráficos para comparar lado a lado.</DialogDescription>
              </div>
              <DialogClose asChild>
                <Button type="button" variant="ghost" size="icon" aria-label="Fechar comparação">
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </DialogClose>
            </div>
            <div className="comparison-dialog-filters">
              <label className="comparison-dialog-search">
                <Search aria-hidden="true" className="size-4" />
                <input
                  type="search"
                  aria-label="Pesquisar gráficos"
                  placeholder="Pesquisar gráficos"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as ComparisonCategory)}
                aria-label="Filtrar por categoria"
              >
                <option value="all">Todos</option>
                <option value="general">Geral</option>
                {chartCategories.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
              <select
                value={chartType}
                onChange={(event) => setChartType(event.target.value)}
                aria-label="Filtrar por tipo de gráfico"
              >
                <option value="all">Todos os tipos</option>
                {chartTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </div>
          </header>

          <div
            ref={results}
            className="comparison-dialog-results"
            data-comparison-results
            role="region"
            aria-label="Seleção de gráficos"
            tabIndex={0}
          >
            {selected.length > 0 && (
              <section className="comparison-dialog-selection" aria-labelledby="comparison-selection-title">
                <h3 ref={selectedHeading} tabIndex={-1} id="comparison-selection-title">Gráficos selecionados</h3>
                <ul>
                  {selected.map((id) => {
                    const title = chartById.get(id)!.title;
                    return (
                      <li key={id}>
                        <button type="button" aria-label={"Remover " + title} onClick={() => {
                          toggle(id);
                          (selected.length > 1 ? selectedHeading.current : results.current)?.focus({ preventScroll: true });
                        }}>
                          <span>{title}</span><X aria-hidden="true" className="size-3.5 shrink-0" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {savedViews.length > 0 && (
              <section className="comparison-dialog-saved" aria-labelledby="comparison-saved-title">
                <h3 id="comparison-saved-title">Visualizações salvas</h3>
                <ul>
                  {savedViews.slice(0, 6).map((view) => (
                    <li key={view.id}>
                      <Link to="/analytics/comparar" search={{ view: view.id }} onClick={() => setOpen(false)}>
                        {view.name}<span>{view.charts.length}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="comparison-dialog-catalogue">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="comparison-dialog-card"
                  data-comparison-chart={item.id}
                  aria-pressed={selected.includes(item.id)}
                  aria-label={item.title}
                  aria-describedby={"comparison-chart-" + item.id + "-description"}
                  onClick={() => toggle(item.id)}
                >
                  <ComparisonChartThumbnail
                    id={item.id}
                    aggregates={aggregates}
                    recurrence={recurrence}
                    positions={history?.positions}
                    rateAudit={rateAudit}
                    recurrenceAudit={recurrenceAudit}
                  />
                  <span className="comparison-dialog-card-copy">
                    <span className="comparison-dialog-card-title">
                      <span>{item.title}</span>
                      <span className="comparison-dialog-card-check" aria-hidden="true"><Check className="size-3.5" /></span>
                    </span>
                    <span id={"comparison-chart-" + item.id + "-description"} className="comparison-dialog-card-description">{item.description}</span>
                    <span className="comparison-dialog-card-type">{item.categoryLabel} · {item.chartType}</span>
                  </span>
                </button>
              ))}
            </div>
            {filtered.length === 0 && <p className="comparison-dialog-empty" role="status">Nenhum gráfico corresponde aos filtros.</p>}
          </div>

          <footer className="comparison-dialog-footer">
            <div role="status" aria-live="polite">
              {selected.length > 0 ? (
                <button className="comparison-dialog-selection-count" type="button" onClick={showSelection}>
                  {countLabel}
                </button>
              ) : <span>Selecione pelo menos um gráfico</span>}
            </div>
            {selected.length > 0 ? (
              <Button asChild className="min-h-11 gap-2">
                <Link to="/analytics/comparar" search={{ charts: selected.join(",") }} onClick={() => setOpen(false)}>
                  <GitCompareArrows aria-hidden="true" className="size-4" /> Abrir comparação
                </Link>
              </Button>
            ) : (
              <Button disabled className="min-h-11 gap-2">
                <GitCompareArrows aria-hidden="true" className="size-4" /> Abrir comparação
              </Button>
            )}
          </footer>
        </Content>
      </DialogPortal>
    </Dialog>
  );
}
