import { getRouteApi } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { useCurrentRole } from "@/hooks/use-current-role";
import { ResponsiveContainer } from "@/components/charts/in-view-container";
import { Button } from "@/components/ui/button";
import {
  captureAnalyticsPortfolioPosition,
  getAnalyticsPortfolioHistory,
} from "@/lib/analytics-portfolio-history.functions";
import { withinRange } from "@/lib/analytics/date-filter";
import { positionDelinquencyRate } from "@/lib/analytics/portfolio-history";
import { fortalezaDateKey } from "@/lib/kpis/derive";
import { AnalyticsDataTable } from "./analytics-data-table";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const shortDate = (date: string) => date.slice(5).split("-").reverse().join("/");
const dateLabel = (date: string) => date.split("-").reverse().join("/");

export function PortfolioHistoryPanel({
  delinquency,
  bounds,
}: {
  delinquency: boolean;
  bounds: { from: string | null; to: string | null };
}) {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const role = useCurrentRole();
  const client = useQueryClient();
  const queryKey = ["analytics", "portfolio-positions", user.id] as const;
  const query = useQuery({
    queryKey,
    queryFn: () => getAnalyticsPortfolioHistory(),
  });
  const capture = useMutation({
    mutationFn: () => captureAnalyticsPortfolioPosition(),
    onSuccess: (status) => {
      if (status === "unavailable") {
        toast.error("O armazenamento de posições está indisponível neste ambiente.");
        return;
      }
      toast.success(
        status === "created" ? "Posição registrada." : "A posição de hoje já foi registrada.",
      );
      void client.invalidateQueries({ queryKey: ["analytics", "portfolio-positions"] });
    },
    onError: () => toast.error("Falha ao registrar a posição."),
  });
  const capturedToday = query.data?.positions.some(({ as_of }) => as_of === fortalezaDateKey());
  const rows =
    query.data?.positions
      .filter(({ as_of }) => withinRange(as_of, bounds))
      .map((position) => ({ ...position, rate: positionDelinquencyRate(position) })) ?? [];
  const latest = rows.at(-1);
  const title = delinquency ? "Evolução da inadimplência" : "Evolução da carteira ativa";

  return (
    <div className="space-y-3">
      {!delinquency && role.data?.isAdmin && query.data?.available && !capturedToday && (
        <Button
          type="button"
          variant="outline"
          disabled={capture.isPending}
          onClick={() => capture.mutate()}
          title="Grava a primeira posição de hoje em homologação."
        >
          {capture.isPending ? "Registrando…" : "Registrar posição de hoje"}
        </Button>
      )}
      {query.isError ? (
        <p role="alert" className="text-sm text-muted-foreground">
          Não foi possível carregar o histórico da carteira.
        </p>
      ) : query.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Consultando posições registradas…
        </p>
      ) : !query.data?.available ? (
        <p className="text-sm text-muted-foreground">
          A captura de posições está disponível apenas em homologação configurada.
        </p>
      ) : !latest ? (
        <p className="text-sm text-muted-foreground">Nenhuma posição registrada no período.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {dateLabel(latest.as_of)} ·{" "}
            {delinquency
              ? `${latest.delinquent_policies} inadimplentes identificadas · ${latest.assessed_policies}/${latest.active_policies} ativas com dados de cobrança · ${latest.threshold_days} dias de atraso`
              : `${latest.active_policies} ativas · ${latest.suspended_policies} suspensas · ${latest.cancelled_policies} canceladas`}
          </p>
          <div className="h-52 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 12, left: 4, bottom: 0, right: 12 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="as_of"
                  tickFormatter={shortDate}
                  minTickGap={28}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  width={57}
                  allowDecimals={delinquency}
                  domain={delinquency ? [0, 1] : [0, "auto"]}
                  tickFormatter={delinquency ? (value: number) => percent.format(value) : undefined}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  labelFormatter={(label) => (typeof label === "string" ? dateLabel(label) : label)}
                  formatter={
                    delinquency
                      ? (value) => (typeof value === "number" ? percent.format(value) : "—")
                      : undefined
                  }
                />
                <Line
                  dataKey={delinquency ? "rate" : "active_policies"}
                  name={delinquency ? "Inadimplência das ativas" : "Apólices ativas"}
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <AnalyticsDataTable
            table={{
              title,
              scope: ["Posições efetivamente capturadas · horário de Fortaleza"],
              columns: delinquency
                ? [
                    "Posição",
                    "Ativas",
                    "Com dados de cobrança",
                    "Inadimplentes identificadas",
                    "Prazo (dias)",
                    "Inadimplência (%)",
                  ]
                : ["Posição", "Ativas", "Suspensas", "Canceladas"],
              rows: rows.map(
                ({
                  as_of,
                  active_policies,
                  suspended_policies,
                  cancelled_policies,
                  assessed_policies,
                  delinquent_policies,
                  threshold_days,
                  rate,
                }) =>
                  delinquency
                    ? [
                        as_of,
                        active_policies,
                        assessed_policies,
                        delinquent_policies,
                        threshold_days,
                        rate === null ? null : rate * 100,
                      ]
                    : [as_of, active_policies, suspended_policies, cancelled_policies],
              ),
            }}
          />
        </>
      )}
      <details className="border-t border-border pt-1 text-xs leading-5 text-muted-foreground">
        <summary className="min-h-11 cursor-pointer py-3 font-medium text-foreground">
          Metodologia
        </summary>
        {delinquency ? (
          <p>
            A taxa usa as apólices ativas da posição como denominador. Se faltar evidência de
            cobrança, o dia exibe a cobertura e a contagem identificada, com lacuna na taxa.
          </p>
        ) : (
          <p>
            A série começa no primeiro registro. Cada ponto representa a carteira observada naquela
            data.
          </p>
        )}
      </details>
    </div>
  );
}
