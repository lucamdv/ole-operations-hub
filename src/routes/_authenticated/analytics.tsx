import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BarChart3, RefreshCw } from "lucide-react";
import { AnalyticsDashboard } from "@/components/analytics/analytics-dashboard";
import { useAnalyticsAggregates } from "@/hooks/use-analytics";
import { useAnalyticsPeriods } from "@/hooks/use-analytics-periods";
import { useKpiTargets } from "@/hooks/use-kpi-targets";
import { useOperationKpis } from "@/hooks/use-operation-kpis";
import { fortalezaDateKey } from "@/lib/kpis/derive";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics · OLÉ COPILOT" },
      { name: "description", content: "Inteligência operacional e financeira da carteira." },
    ],
  }),
  component: AnalyticsPage,
});

function monthPeriod(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    granularity: "month" as const,
    startDate: `${month}-01`,
    endDate: new Date(Date.UTC(year!, monthNumber!, 0)).toISOString().slice(0, 10),
  };
}

function AnalyticsPage() {
  const queryClient = useQueryClient();
  const { targets } = useKpiTargets();
  const { periods, setPeriods } = useAnalyticsPeriods();
  const recurrenceMonth = periods.auditMonth ?? fortalezaDateKey().slice(0, 7);
  const aggregates = useAnalyticsAggregates(targets.inadimplenciaDias);
  const operation = useOperationKpis(targets.resolucaoSlaHoras, monthPeriod(recurrenceMonth));

  if (!aggregates.data) {
    if (aggregates.isLoading) return <AnalyticsLoading />;
    return (
      <div className="mx-auto w-full max-w-[1320px]">
        <div className="panel flex min-h-72 flex-col items-center justify-center p-8 text-center">
          <BarChart3 aria-hidden="true" className="mb-3 h-8 w-8 text-destructive" />
          <h1 className="text-[15px] font-semibold">Não foi possível carregar o Analytics</h1>
          <p className="mt-1 max-w-lg text-xs text-muted-foreground">
            {(aggregates.error as Error | undefined)?.message ??
              "Falha ao consolidar os dados da carteira."}
          </p>
          <button
            type="button"
            onClick={() => aggregates.refetch()}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground"
          >
            <RefreshCw aria-hidden="true" className="size-4" /> Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  return (
    <AnalyticsDashboard
      aggregates={aggregates.data}
      periods={periods}
      setPeriods={setPeriods}
      recurrence={operation.data?.recurrence ?? null}
      recurrenceMonth={recurrenceMonth}
      loadingRecurrence={operation.isFetching}
      refreshing={aggregates.isFetching}
      lastUpdatedAt={aggregates.dataUpdatedAt}
      refreshError={aggregates.isRefetchError}
      onRefresh={() => {
        void queryClient.invalidateQueries({ queryKey: ["analytics"] });
        void queryClient.invalidateQueries({ queryKey: ["kpis", "operation"] });
      }}
    />
  );
}

function AnalyticsLoading() {
  return (
    <div role="status" className="mx-auto w-full max-w-[1320px] space-y-5">
      <span className="sr-only">Carregando Analytics</span>
      <div className="h-8 w-44 rounded-lg bg-surface-2 motion-safe:animate-pulse" />
      <div className="panel h-48 bg-surface-2/25 motion-safe:animate-pulse" />
    </div>
  );
}
