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
import { formatInt } from "@/lib/format";
import { fortalezaDateKey } from "@/lib/kpis/derive";
import { AnalyticsDataTable } from "./analytics-data-table";
import { portfolioPlotRows } from "./portfolio-history-plot";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const shortDate = (date: string) => date.slice(5).split("-").reverse().join("/");
const dateLabel = (date: string) => date.split("-").reverse().join("/");
const plottedDate = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);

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
  const hasLegacy = rows.some(({ coverage_key }) => !coverage_key);
  const hasCertified = rows.some(({ coverage_key }) => !!coverage_key);
  const coverage = query.data?.coverage;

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
          <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
            <time className="font-medium text-foreground" dateTime={latest.as_of}>{dateLabel(latest.as_of)}</time>
            <span>{delinquency
              ? `${formatInt(latest.delinquent_policies)} inadimplentes identificadas · ${formatInt(latest.assessed_policies)} de ${formatInt(latest.active_policies)} ativas com dados de cobrança · ${latest.threshold_days} dias de atraso`
              : `${formatInt(latest.active_policies)} ativas · ${formatInt(latest.suspended_policies)} suspensas · ${formatInt(latest.cancelled_policies)} canceladas`}</span>
          </p>
          <ul aria-label="Legenda" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {hasCertified && <li className="flex items-center gap-2">
              <span aria-hidden="true" className="block w-4 border-t-2 border-primary" />
              Posições com cobertura identificada
            </li>}
            {hasLegacy && <li className="flex items-center gap-2">
              <span aria-hidden="true" className="block size-2 rounded-full border border-muted-foreground" />
              Capturas sem identificação de cobertura
            </li>}
          </ul>
          <div className="h-44 min-w-0 sm:h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={portfolioPlotRows(rows, delinquency)} margin={{ top: 8, left: 0, bottom: 0, right: 9 }} accessibilityLayer>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="timestamp"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  ticks={rows.map(({ as_of }) => Date.parse(as_of))}
                  tickFormatter={(value: number) => shortDate(plottedDate(value))}
                  minTickGap={20}
                  padding={{ left: 8, right: 8 }}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                />
                <YAxis
                  width={52}
                  allowDecimals={delinquency}
                  domain={delinquency ? [0, 1] : [0, "auto"]}
                  tickFormatter={delinquency ? (value: number) => percent.format(value) : formatInt}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                />
                <Tooltip
                  labelFormatter={(label) => (typeof label === "number" ? dateLabel(plottedDate(label)) : "")}
                  formatter={(value) => typeof value === "number" ? delinquency ? percent.format(value) : formatInt(value) : "—"}
                  contentStyle={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", borderRadius: 8 }}
                />
                {hasCertified && <Line
                  dataKey="certified"
                  name={delinquency ? "Inadimplência das ativas" : "Apólices ativas"}
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={{ r: 3, fill: "var(--primary)", stroke: "var(--surface)" }}
                  isAnimationActive={false}
                  connectNulls={false}
                />}
                {hasLegacy && <Line
                  dataKey="legacy"
                  name={delinquency ? "Inadimplência das ativas" : "Apólices ativas"}
                  stroke="none"
                  dot={{ r: 3, fill: "var(--surface)", stroke: "var(--muted-foreground)", strokeWidth: 1.6 }}
                  activeDot={{ r: 4, fill: "var(--surface)", stroke: "var(--muted-foreground)" }}
                  isAnimationActive={false}
                />}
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
                    "Cobertura identificada",
                  ]
                : ["Posição", "Ativas", "Suspensas", "Canceladas", "Cobertura identificada"],
              rows: rows.map(
                ({
                  as_of,
                  active_policies,
                  suspended_policies,
                  cancelled_policies,
                  assessed_policies,
                  delinquent_policies,
                  threshold_days,
                  coverage_key,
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
                        coverage_key ? "Sim" : "Sem identificação",
                      ]
                    : [as_of, active_policies, suspended_policies, cancelled_policies, coverage_key ? "Sim" : "Sem identificação"],
              ),
            }}
          />
        </>
      )}
      {coverage && <p className="text-xs text-muted-foreground">
        Histórico da base: {formatInt(coverage.capturedDays)} dias registrados, {formatInt(coverage.gaps)} dias sem registro.
        {coverage.transitions.unresolved > 0 && ` ${formatInt(coverage.transitions.unresolved)} transições com cobertura pendente.`}
      </p>}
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
            Cada ponto representa a carteira observada naquela data. A linha conecta dias consecutivos
            com a mesma cobertura identificada.
          </p>
        )}
      </details>
    </div>
  );
}
