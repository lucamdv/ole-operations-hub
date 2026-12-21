import { getRouteApi } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AnalyticsDataTable } from "./analytics-data-table";
import { ContextualFilters, PanelPeriodFields } from "./contextual-filters";
import { buildAuditTrend } from "./operational-coverage";
import { getAnalyticsOperationalAudit } from "@/lib/analytics-operational.functions";
import type {
  OperationalAuditBounds,
  OperationalAuditScope,
} from "@/lib/analytics/operational-audit";
import { formatPanelPeriod, resolveRange, type DateRangeState } from "@/lib/analytics/date-filter";
import { AUDIT_ERROR_GROUPS, KNOWN_AUDIT_ERROR_TYPES } from "@/lib/audit/error-groups";
import { formatInt } from "@/lib/format";
import "./operational-charts.css";

const rateTitle = "Taxa de Inconsistências";
const recurrenceTitle = "Reincidências por tipo de erro";
const severityOptions = {
  erro: "Erro",
  alerta: "Alerta",
  info: "Informativa ou ausente",
};
const defaultPeriod: DateRangeState = { preset: "3m", from: null, to: null };
const pt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const rateLabel = (value: number | null) => (value === null ? "—" : pt.format(value) + "%");
const decimalLabel = (value: number | null) => (value === null ? "—" : pt.format(value));
const countLabel = (value: number | null) => (value === null ? "—" : formatInt(value));
const typeLabel = (type: string) => (type === "other" ? "Outros tipos" : type);
const shortMonth = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});
const chartDate = (period: string) =>
  period.length === 7
    ? shortMonth.format(new Date(period + "-01T12:00:00Z")).replace(".", "")
    : period.slice(5).split("-").reverse().join("/");
const selectStyle =
  "min-h-11 w-full min-w-0 rounded-md border border-border bg-surface px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring";

function Controls({
  scope,
  setScope,
  period,
  setPeriod,
  recurrence,
}: {
  scope: OperationalAuditScope;
  setScope: (patch: Partial<OperationalAuditScope>) => void;
  period: DateRangeState;
  setPeriod: (period: DateRangeState) => void;
  recurrence: boolean;
}) {
  const granularityLabel = scope.granularity === "week" ? "Semanal" : "Mensal";
  return (
    <ContextualFilters
      label="Filtros de auditoria"
      summary={granularityLabel + " · " + formatPanelPeriod(period, false)}
    >
      <PanelPeriodFields
        period={{
          value: period,
          label: "Data da auditoria",
          own: false,
          onChange: setPeriod,
        }}
      />
      <label className="grid gap-1 text-xs">
        Granularidade
        <select
          className={selectStyle}
          value={scope.granularity}
          onChange={(event) =>
            setScope({ granularity: event.target.value as OperationalAuditScope["granularity"] })
          }
        >
          <option value="week">Semanal</option>
          <option value="month">Mensal</option>
        </select>
      </label>
      {recurrence && (
        <label className="grid gap-1 text-xs">
          Categoria
          <select
            className={selectStyle}
            value={scope.category ?? ""}
            onChange={(event) =>
              setScope({
                category: (event.target.value || undefined) as OperationalAuditScope["category"],
              })
            }
          >
            <option value="">Todas as categorias</option>
            {Object.values(AUDIT_ERROR_GROUPS).map(({ codigo, nome }) => (
              <option value={codigo} key={codigo}>
                {nome}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="grid gap-1 text-xs">
        Severidade
        <select
          className={selectStyle}
          value={scope.severity ?? ""}
          onChange={(event) =>
            setScope({
              severity: (event.target.value || undefined) as OperationalAuditScope["severity"],
            })
          }
        >
          <option value="">Todas as severidades</option>
          {Object.entries(severityOptions).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs">
        Tipo de ocorrência
        <select
          className={selectStyle}
          value={scope.occurrenceType ?? ""}
          onChange={(event) => setScope({ occurrenceType: event.target.value || undefined })}
        >
          <option value="">Todos os tipos de ocorrência</option>
          {[...KNOWN_AUDIT_ERROR_TYPES, "other"].map((type) => (
            <option value={type} key={type}>
              {typeLabel(type)}
            </option>
          ))}
        </select>
      </label>
    </ContextualFilters>
  );
}

function useAuditPanel(bounds?: OperationalAuditBounds) {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const [periodOverride, setPeriod] = useState<DateRangeState>();
  const [displayFilters, setDisplayFilters] = useState<
    Omit<OperationalAuditScope, keyof OperationalAuditBounds>
  >({ granularity: "month" });
  const period =
    periodOverride ??
    (bounds
      ? { preset: bounds.from || bounds.to ? ("custom" as const) : ("all" as const), ...bounds }
      : defaultPeriod);
  const scope = { ...resolveRange(period), ...displayFilters };
  const query = useQuery({
    queryKey: ["analytics", "operationalAudit", user.id, scope] as const,
    queryFn: () => getAnalyticsOperationalAudit({ data: scope }),
    staleTime: 60_000,
  });
  const setScope = (patch: Partial<OperationalAuditScope>) =>
    setDisplayFilters((current) => ({ ...current, ...patch }));
  return {
    query,
    controls: { scope, setScope, period, setPeriod },
    exportScope: [
      ["Período de auditoria", formatPanelPeriod(period, false)].join(" · "),
      scope.granularity === "week" ? "Semanal" : "Mensal",
      scope.category ? AUDIT_ERROR_GROUPS[scope.category].nome : "Todas as categorias",
      scope.severity ? severityOptions[scope.severity] : "Todas as severidades",
      scope.occurrenceType ? typeLabel(scope.occurrenceType) : "Todos os tipos de ocorrência",
    ],
  };
}

function AuditRequestState({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <p
      role={retry ? "alert" : "status"}
      className="rounded-md border border-border p-3 text-sm text-muted-foreground"
    >
      {children}
      {retry && (
        <button type="button" onClick={retry} className="ml-2 min-h-11 text-primary underline">
          Tentar novamente
        </button>
      )}
    </p>
  );
}

function AuditTrend({
  data,
  name,
  percent,
}: {
  data: Array<{ period: string; value: number | null }>;
  name: string;
  percent?: boolean;
}) {
  const { first, last, observed, rows } = buildAuditTrend(data);
  if (!first || !last) return null;

  const fullDate = (period: string) =>
    period.length === 7 ? chartDate(period) : period.split("-").reverse().join("/");
  const compact = observed <= 3;
  return (
    <figure className="min-w-0">
      <figcaption className="analytics-observed-period">
        {first === last
          ? `Cobertura observada em ${fullDate(first)}`
          : `Cobertura observada de ${fullDate(first)} a ${fullDate(last)} (${observed} períodos com apuração)`}
        {rows.length > observed && ". Há lacunas entre as apurações."}
      </figcaption>
      {observed > 1 && (
        <div className="analytics-operational-plot" data-compact={compact || undefined}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="period"
                tickFormatter={chartDate}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
              />
              <YAxis
                domain={percent ? [0, 100] : [0, "auto"]}
                tickCount={compact ? 3 : 5}
                tickFormatter={(value: number) => (percent ? value + "%" : formatInt(value))}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={42}
                allowDecimals={false}
              />
              <Tooltip
                labelFormatter={(period) => chartDate(String(period))}
                formatter={(value) => [
                  typeof value !== "number" ? "—" : percent ? rateLabel(value) : countLabel(value),
                  name,
                ]}
                contentStyle={{
                  backgroundColor: "var(--surface-2)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Line
                dataKey="value"
                name={name}
                type="linear"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={observed <= 24 || rows.length > observed ? { r: 3 } : false}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}

function AuditMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums tracking-tight">{value}</dd>
    </div>
  );
}

function Methodology({ children }: { children: ReactNode }) {
  return (
    <details className="border-t border-border pt-1 text-xs text-muted-foreground">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium text-foreground">
        Metodologia
      </summary>
      <p className="pb-2 leading-relaxed">{children}</p>
    </details>
  );
}

export function InconsistencyRatePanel({ bounds }: { bounds?: OperationalAuditBounds }) {
  const { query, controls, exportScope } = useAuditPanel(bounds);
  const rate = query.data?.rate;
  const total = rate?.total;
  return (
    <div className="analytics-audit-panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Unidade auditada · Apólice por execução</p>
        <Controls {...controls} recurrence={false} />
      </div>
      {query.isError ? (
        <AuditRequestState retry={() => void query.refetch()}>
          Falha ao carregar o recorte da auditoria.
        </AuditRequestState>
      ) : !total || !rate ? (
        <AuditRequestState>Calculando o recorte da auditoria…</AuditRequestState>
      ) : (
        <>
          <dl className="analytics-audit-metrics">
            <AuditMetric label="Taxa" value={rateLabel(total.ratePercent)} />
            <AuditMetric
              label="Apólices com achado"
              value={countLabel(total.audited ? total.inconsistent : null)}
            />
            <AuditMetric
              label="Apólices auditadas"
              value={countLabel(total.validRuns ? total.audited : null)}
            />
            <AuditMetric
              label="Achados por apólice auditada"
              value={decimalLabel(total.findingsPerAudit)}
            />
          </dl>
          {(total.partialRuns > 0 || total.skippedRuns > 0 || total.unmatchedFindingsRuns > 0) && (
            <p role="status" className="text-xs text-muted-foreground">
              Cobertura da auditoria
              {total.partialRuns > 0 &&
                ` · ${formatInt(total.partialRuns)} ${total.partialRuns === 1 ? "execução parcial" : "execuções parciais"}`}
              {total.skippedRuns > 0 &&
                ` · ${formatInt(total.skippedRuns)} sem base para este recorte`}
              {total.unmatchedFindingsRuns > 0 &&
                ` · ${formatInt(total.unmatchedFindingsRuns)} com detalhamento indisponível`}
            </p>
          )}
          {total.ratePercent === null ? (
            <AuditRequestState>
              {total.validRuns > 0
                ? "As execuções elegíveis registram zero apólices efetivamente auditadas."
                : total.skippedRuns > 0
                  ? "Sem contagens reconciliadas para calcular a taxa neste recorte."
                  : "Sem execuções de auditoria concluídas no período."}
            </AuditRequestState>
          ) : (
            <AuditTrend
              data={rate.periods.map(({ period, ratePercent }) => ({ period, value: ratePercent }))}
              name="Taxa"
              percent
            />
          )}
          <AnalyticsDataTable
            table={{
              title: rateTitle,
              scope: [...exportScope, "Apólice por execução"],
              columns: [
                "Período",
                "Auditadas",
                "Com achado",
                "Taxa (%)",
                "Ocorrências únicas na execução",
                "Achados por apólice auditada",
                "Execuções com base",
                "Execuções parciais",
                "Execuções sem base",
                "Detalhamento indisponível",
              ],
              rows: [
                [
                  "Total",
                  total.validRuns ? total.audited : null,
                  total.audited ? total.inconsistent : null,
                  total.ratePercent,
                  total.validRuns ? total.occurrences : null,
                  total.findingsPerAudit,
                  total.validRuns,
                  total.partialRuns,
                  total.skippedRuns,
                  total.unmatchedFindingsRuns,
                ],
                ...rate.periods.map((row) => [
                  row.period,
                  row.validRuns ? row.audited : null,
                  row.audited ? row.inconsistent : null,
                  row.ratePercent,
                  row.validRuns ? row.occurrences : null,
                  row.findingsPerAudit,
                  row.validRuns,
                  row.partialRuns,
                  row.skippedRuns,
                  row.unmatchedFindingsRuns,
                ]),
              ],
            }}
          />
        </>
      )}
      <Methodology>
        A taxa divide as apólices com ao menos um achado pelas apólices efetivamente auditadas. A
        mesma apólice pode ser contada em execuções diferentes. Filtros de achados selecionam o
        numerador dentro da mesma base auditada. Uma execução parcial contribui com as apólices
        comprovadamente auditadas. A densidade conta ocorrências distintas por apólice, tipo e
        endosso dentro de cada execução.
      </Methodology>
    </div>
  );
}

export function OperationalRecurrencePanel({ bounds }: { bounds?: OperationalAuditBounds }) {
  const { query, controls, exportScope } = useAuditPanel(bounds);
  const recurrence = query.data?.recurrence;
  const [view, setView] = useState<"type" | "category">("type");
  const types = (recurrence?.types ?? []).map((row) => ({
    label: typeLabel(row.type),
    total: row.total,
  }));
  const categories = (recurrence?.categories ?? []).map((row) => ({
    label: AUDIT_ERROR_GROUPS[row.category].nome,
    total: row.total,
  }));
  const breakdown = (view === "type" ? types : categories)
    .filter(({ total }) => total > 0)
    .sort(
      (left, right) => right.total - left.total || left.label.localeCompare(right.label, "pt-BR"),
    );
  return (
    <div className="analytics-audit-panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Ocorrência · Apólice, tipo e endosso</p>
        <Controls {...controls} recurrence />
      </div>
      {query.isError ? (
        <AuditRequestState retry={() => void query.refetch()}>
          Falha ao carregar o histórico de auditorias.
        </AuditRequestState>
      ) : !recurrence ? (
        <AuditRequestState>Calculando reincidências…</AuditRequestState>
      ) : recurrence.runs === 0 ? (
        <AuditRequestState>Sem execuções concluídas no período.</AuditRequestState>
      ) : (
        <>
          <div className="analytics-recurrence-breakdown">
            <div className="min-w-0">
              <dl className="grid grid-cols-2 gap-3 px-2">
                <AuditMetric
                  label="Reincidências no recorte"
                  value={countLabel(recurrence.total)}
                />
                <AuditMetric label="Execuções concluídas" value={countLabel(recurrence.runs)} />
              </dl>
              <AuditTrend
                data={recurrence.periods.map(({ period, total }) => ({ period, value: total }))}
                name="Reincidências"
              />
            </div>
            <div className="min-w-0 rounded-lg border border-border p-3">
              <label className="grid gap-1 text-xs">
                Agrupar ocorrências
                <select
                  className={selectStyle}
                  value={view}
                  onChange={(event) => setView(event.target.value as typeof view)}
                >
                  <option value="type">Tipo de ocorrência</option>
                  <option value="category">Categoria</option>
                </select>
              </label>
              {breakdown.length ? (
                <dl className="mt-2 divide-y divide-border">
                  {breakdown.map(({ label, total }) => (
                    <div
                      key={label}
                      className="flex items-start justify-between gap-3 py-2 text-xs"
                    >
                      <dt className="min-w-0 break-words text-muted-foreground">{label}</dt>
                      <dd className="font-medium tabular-nums">{formatInt(total)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  Sem reincidências no total do recorte.
                </p>
              )}
            </div>
          </div>
          {recurrence.partialRuns > 0 && (
            <p role="status" className="text-xs text-muted-foreground">
              Cobertura parcial em {formatInt(recurrence.partialRuns)} execuções.
            </p>
          )}
          <AnalyticsDataTable
            table={{
              title: recurrenceTitle,
              scope: exportScope,
              columns: ["Dimensão", "Grupo", "Reincidências", "Execuções"],
              rows: [
                ["Recorte", "Total", recurrence.total, recurrence.runs],
                ...recurrence.periods.map((row) => ["Período", row.period, row.total, row.runs]),
                ...breakdown.map((row) => [
                  view === "type" ? "Tipo de ocorrência" : "Categoria",
                  row.label,
                  row.total,
                  null,
                ]),
              ],
            }}
          />
        </>
      )}
      <Methodology>
        Um achado é reincidente se o tipo já apareceu antes do início do recorte. A mesma combinação
        de apólice, tipo e endosso conta uma vez no total. Cada ponto aplica a mesma regra ao seu
        intervalo. O total deduplicado pode diferir da soma dos pontos. As exceções vigentes da
        auditoria são respeitadas.
      </Methodology>
    </div>
  );
}
