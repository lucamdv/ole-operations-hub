import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AnalyticsDataTable } from "./analytics-data-table";
import { ContextualFilters } from "./contextual-filters";
import type { AnalyticsAggregates } from "@/lib/analytics.functions";
import { CONTRACT_STATES, type PortfolioState } from "@/lib/analytics/contract-scope";
import { formatRangeBadge } from "@/lib/analytics/date-filter";
import {
  CORRECTION_BANDS,
  ISSUANCE_CATEGORIES,
  deriveOperationalCorrections,
  deriveOperationalIssuance,
  type CorrectionBand,
  type EndorsementFilter,
  type IssuanceGranularity,
  type IssuanceKind,
} from "@/lib/analytics/operational-emissions";
import { formatInt } from "@/lib/format";
import "./operational-charts.css";

type Bounds = { from: string | null; to: string | null };
const issuanceTitle = "Emissões por mês e por tipo";
const correctionTitle = "Correções por apólice";
const granularities = { month: "Mensal", quarter: "Trimestral", year: "Anual" };
const kinds = { all: "Todas as emissões", policy: "Apólices", endorsement: "Endossos" };
const stateLabels: Record<PortfolioState, string> = {
  ATIVA: "Ativa",
  SUSPENSA: "Suspensa",
  CANCELADA: "Cancelada",
};
const issuanceColors = {
  apolices: "var(--primary)",
  endossoAFatura: "var(--chart-2)",
  endossoACorrecao: "var(--chart-3)",
  endossoC: "var(--chart-4)",
  endossoB: "var(--chart-5)",
  endossoD: "var(--muted-foreground)",
};
const selectStyle =
  "min-h-11 w-full min-w-0 rounded-md border border-border bg-surface px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring";
const tick = { fill: "var(--muted-foreground)", fontSize: 11 };
const tooltipStyle = {
  backgroundColor: "var(--surface-2)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  fontSize: 12,
};
const formatCount = (value: unknown) => (typeof value === "number" ? formatInt(value) : "—");
const boundLabel = (bounds: Bounds) =>
  formatRangeBadge({ preset: "custom", ...bounds }) ?? "Todo o período";
const monthLabel = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function describeRecordedMonths(first: string | undefined, last: string | undefined) {
  if (!first || !last) return "Sem datas disponíveis na base.";
  const label = (month: string) => monthLabel.format(new Date(month + "-01T12:00:00Z"));
  return first === last ? `Registros datados em ${label(first)}.` :
    `Registros datados entre ${label(first)} e ${label(last)}.`;
}

function Empty({ children }: { children: string }) {
  return (
    <p className="rounded-md bg-surface-2 p-3 text-sm text-muted-foreground">
      {children}
    </p>
  );
}

export function OperationalIssuanceChart({
  aggregates,
  bounds,
}: {
  aggregates: AnalyticsAggregates;
  bounds: Bounds;
}) {
  const [granularity, setGranularity] = useState<IssuanceGranularity>("month");
  const [kind, setKind] = useState<IssuanceKind>("all");
  const [endorsement, setEndorsement] = useState<EndorsementFilter>("all");
  const evidence = aggregates.observedIssuances;
  const observed = evidence?.months ?? [];
  const current = deriveOperationalIssuance(observed, bounds, granularity, kind, endorsement);
  const compact = current.series.length <= 3;
  const availableEndorsements = Object.entries(ISSUANCE_CATEGORIES).filter(
    ([value]) =>
      value !== "apolices" &&
      ((value !== "endossoB" && value !== "endossoD") ||
        observed.some((row) => (row[value] ?? 0) > 0)),
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">Emissões no recorte</p>
          <p className="text-xl font-semibold tabular-nums tracking-tight">
            {current.series.length ? formatInt(current.total) : "—"}
          </p>
        </div>
        <ContextualFilters
          label="Exibição"
          summary={granularities[granularity] + " · " + kinds[kind]}
        >
          <label className="grid gap-1 text-xs">
            Granularidade
            <select
              className={selectStyle}
              value={granularity}
              onChange={(event) => setGranularity(event.target.value as IssuanceGranularity)}
            >
              {Object.entries(granularities).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Tipo de emissão
            <select
              className={selectStyle}
              value={kind}
              onChange={(event) => setKind(event.target.value as IssuanceKind)}
            >
              {Object.entries(kinds).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {kind === "endorsement" && (
            <label className="grid gap-1 text-xs">
              Tipo de endosso
              <select
                className={selectStyle}
                value={endorsement}
                onChange={(event) => setEndorsement(event.target.value as EndorsementFilter)}
              >
                <option value="all">Todos os endossos</option>
                {availableEndorsements.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </ContextualFilters>
      </div>
      {!evidence ? (
        <Empty>Fonte de datas de emissão indisponível.</Empty>
      ) : current.total === 0 ? (
        <Empty>Sem emissões identificadas para esta seleção.</Empty>
      ) : (
        <div className="analytics-operational-plot" data-compact={compact || undefined}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={current.series}
              margin={{ top: 12, right: 16, bottom: 4, left: 4 }}
            >
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={tick}
                minTickGap={24}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={tick}
                width={40}
                tickCount={compact ? 3 : 5}
                allowDecimals={false}
              />
              <Tooltip formatter={formatCount} contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {current.categories.map((category) => (
                <Bar
                  key={category}
                  dataKey={category}
                  name={ISSUANCE_CATEGORIES[category]}
                  fill={issuanceColors[category]}
                  stackId="emissions"
                  maxBarSize={40}
                  isAnimationActive={false}
                />
              ))}
              {current.categories.length > 1 && current.series.length > 1 && (
                <Line
                  dataKey="total"
                  name="Total"
                  stroke="var(--foreground)"
                  strokeWidth={1.5}
                  dot={false}
                  isAnimationActive={false}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      {evidence && (
        <p className="analytics-observed-period">
          {describeRecordedMonths(observed[0]?.month, observed.at(-1)?.month)}
        </p>
      )}
      {!!evidence?.undated && (
        <p className="text-xs text-muted-foreground">
          Cobertura parcial · {formatInt(evidence.undated)} emissões sem data de origem na base.
        </p>
      )}
      {evidence && (
        <AnalyticsDataTable
          table={{
            title: issuanceTitle,
            scope: [
              boundLabel(bounds),
              granularities[granularity],
              kinds[kind],
              ...(kind === "endorsement" && endorsement !== "all"
                ? [ISSUANCE_CATEGORIES[endorsement]]
                : []),
              ...(evidence.undated
                ? [formatInt(evidence.undated) + " emissões sem data na base"]
                : []),
            ],
            columns: [
              "Período",
              ...current.categories.map((category) => ISSUANCE_CATEGORIES[category]),
              "Total",
            ],
            rows: current.series.map((row) => [
              row.period,
              ...current.categories.map((category) => row[category]),
              row.total,
            ]),
          }}
        />
      )}
      <details className="border-t border-border pt-1 text-xs text-muted-foreground">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium text-foreground">
          Metodologia
        </summary>
        <p className="pb-2 leading-relaxed">
          O período inclui os meses das duas datas-limite. A regra vigente classifica os endossos A
          até a cadência acumulada desde a vigência como faturamento. O excedente entra como
          correção estimada.
        </p>
      </details>
    </div>
  );
}

export function OperationalCorrectionHistogram({
  aggregates,
  bounds,
  contractScope,
}: {
  aggregates: AnalyticsAggregates;
  bounds: Bounds;
  contractScope?: readonly PortfolioState[];
}) {
  const [band, setBand] = useState<CorrectionBand>("all");
  const [status, setStatus] = useState<PortfolioState | "all">("all");
  const states = contractScope ?? (status === "all" ? undefined : [status]);
  const current = deriveOperationalCorrections(
    aggregates.correctionsByPolicy,
    bounds,
    states,
    band,
  );
  const compact = current.buckets.length <= 3;
  let first: string | undefined;
  let last: string | undefined;
  for (const { state, correctionMonths } of aggregates.correctionsByPolicy) {
    if (states && (!state || !states.includes(state))) continue;
    for (const month of correctionMonths) {
      if (!first || month < first) first = month;
      if (!last || month > last) last = month;
    }
  }
  const statusLabel = states?.length
    ? states.map((state) => stateLabels[state]).join(", ")
    : states
      ? "Nenhuma situação selecionada"
      : "Todas as situações";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">Correções classificadas</p>
          <p className="text-xl font-semibold tabular-nums tracking-tight">
            {formatInt(current.totalCorrections)}
          </p>
        </div>
        <ContextualFilters label="Exibição" summary={statusLabel + " · " + CORRECTION_BANDS[band]}>
          {contractScope === undefined && (
            <label className="grid gap-1 text-xs">
              Situação contratual atual
              <select
                className={selectStyle}
                value={status}
                onChange={(event) => setStatus(event.target.value as PortfolioState | "all")}
              >
                <option value="all">Todas as situações</option>
                {CONTRACT_STATES.map((value) => (
                  <option key={value} value={value}>
                    {stateLabels[value]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="grid gap-1 text-xs">
            Faixa por apólice
            <select
              className={selectStyle}
              value={band}
              onChange={(event) => setBand(event.target.value as CorrectionBand)}
            >
              {(["all", "0", "1", "2-4", "5+"] as const).map((value) => (
                <option key={value} value={value}>
                  {CORRECTION_BANDS[value]}
                </option>
              ))}
            </select>
          </label>
        </ContextualFilters>
      </div>
      {current.buckets.length === 0 ? (
        <Empty>Sem apólices para compor o histograma nesta seleção.</Empty>
      ) : (
        <div className="analytics-operational-plot" data-compact={compact || undefined}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={current.buckets} margin={{ top: 12, right: 16, bottom: 14, left: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={tick}
                label={{
                  value: "Correções por apólice",
                  position: "insideBottom",
                  offset: -10,
                  fill: "var(--muted-foreground)",
                  fontSize: 11,
                }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={tick}
                width={40}
                tickCount={compact ? 3 : 5}
                allowDecimals={false}
              />
              <Tooltip
                labelFormatter={(range) => range + " correções por apólice"}
                formatter={formatCount}
                contentStyle={tooltipStyle}
              />
              <Bar
                dataKey="count"
                name="Apólices"
                fill="var(--primary)"
                maxBarSize={40}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="analytics-observed-period">{describeRecordedMonths(first, last)}</p>
      <p className="text-xs text-muted-foreground">
        {formatInt(current.totalPolicies)} apólices na distribuição
        {current.excludedUnknownDate > 0 && (
          <>
            {" "}
            · {formatInt(current.excludedUnknownDate)} apólices fora da faixa por data desconhecida
          </>
        )}
        {!!current.unknownCurrentState && states && (
          <> · {formatInt(current.unknownCurrentState)} da base sem situação atual vinculada</>
        )}
      </p>
      <AnalyticsDataTable
        table={{
          title: correctionTitle,
          scope: [boundLabel(bounds), "Situação atual · " + statusLabel, CORRECTION_BANDS[band]],
          columns: ["Correções por apólice", "Apólices"],
          rows: current.buckets.map(({ label, count }) => [label, count]),
        }}
      />
      <details className="border-t border-border pt-1 text-xs text-muted-foreground">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium text-foreground">
          Metodologia
        </summary>
        <p className="pb-2 leading-relaxed">
          A distribuição conta endossos A que excedem a cadência acumulada de faturamento. O período
          inclui os meses das duas datas-limite. O filtro de situação usa a posição contratual
          atual. A fonte ainda carece de motivo estruturado da correção.
        </p>
      </details>
    </div>
  );
}
