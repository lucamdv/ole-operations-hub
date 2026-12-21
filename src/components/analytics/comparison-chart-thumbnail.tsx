import { memo, useId, type ReactNode } from "react";
import nationalMesh from "../../../public/analytics-geography/BR.json" with { type: "json" };
import type { AnalyticsAggregates } from "../../lib/analytics.functions";
import { summarizeBeneficiaryRelations } from "../../lib/analytics/beneficiary-relations.ts";
import { buildCohortMatrix } from "../../lib/analytics/cohort-matrix.ts";
import { CONTRACT_STATES, resolveContractStates } from "../../lib/analytics/contract-scope.ts";
import {
  buildDynamicAgeHistogram,
  buildDynamicHistogram,
} from "../../lib/analytics/dashboard-core.ts";
import {
  COLLECTION_AGE_RANGES,
  COLLECTION_STAGES,
  summarizeDocumentaryCollection,
} from "../../lib/analytics/documentary-collection.ts";
import { geographicFillLevel, geographicScopeMask } from "../../lib/analytics/geography.ts";
import {
  fitMapBounds,
  meshBounds,
  type GeographicShape,
} from "../../lib/analytics/geography-viewport.ts";
import type { AnalyticsChartId } from "../../lib/analytics/module-config";
import { derivePaymentTime } from "../../lib/analytics/payment-time.ts";
import type { OperationalAuditReport } from "../../lib/analytics/operational-audit";
import {
  deriveOperationalCorrections,
  deriveOperationalIssuance,
} from "../../lib/analytics/operational-emissions.ts";
import {
  positionDelinquencyRate,
  type PortfolioPosition,
} from "../../lib/analytics/portfolio-history.ts";
import {
  summarizePortfolioAge,
  summarizePortfolioProfessions,
  summarizePortfolioStatus,
} from "../../lib/analytics/portfolio-profile-summary.ts";
import { REPASSE_RULES } from "../../lib/analytics/repasse-rules.ts";
import type { RecurrenceKpi } from "../../lib/kpis/derive";
import { buildAuditTrend } from "./operational-coverage.ts";
import { portfolioPlotRows } from "./portfolio-history-plot.ts";
import "./geographic-intelligence.css";
import "./comparison-chart-thumbnail.css";

type Props = {
  id: AnalyticsChartId;
  aggregates: AnalyticsAggregates;
  recurrence: RecurrenceKpi | null;
  positions?: readonly PortfolioPosition[];
  rateAudit?: OperationalAuditReport["rate"];
  recurrenceAudit?: OperationalAuditReport["recurrence"];
};

const bounds = { from: null, to: null };
const primary = "var(--primary)";
const info = "var(--info)";
const success = "var(--success)";
const warning = "var(--warning)";
const destructive = "var(--destructive)";
const foreground = "var(--foreground)";
const muted = "var(--muted-foreground)";
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const money = (value: number) => "US$ " + compact.format(value);
const count = (value: number | null) => (value === null ? "—" : compact.format(value));
const maxPoints = 14;

type Metric = { label: string; value: string; color?: string };
type RankingRow = { label: string; value: number; fraction: number; color?: string };
type PlotColumn = { values: readonly number[] };
type PlotSeries = {
  values: readonly (number | null)[];
  color: string;
  dash?: string;
  dots?: "solid" | "hollow";
};

function Metrics({ entries }: { entries: readonly Metric[] }) {
  return (
    <span className="comparison-thumbnail-metrics">
      {entries.map(({ label, value, color }) => (
        <span key={label} className="comparison-thumbnail-metric">
          <span>{label}</span>
          <strong style={{ color }}>{value}</strong>
        </span>
      ))}
    </span>
  );
}

function Ranking({ rows, caption }: { rows: readonly RankingRow[]; caption?: string }) {
  return (
    <span className="comparison-thumbnail-ranking">
      {caption && <strong className="comparison-thumbnail-caption">{caption}</strong>}
      {rows.map(({ label, value, fraction, color }) => (
        <span className="comparison-thumbnail-ranking-row" key={label}>
          <span>{label}</span>
          <strong>{count(value)}</strong>
          <span className="comparison-thumbnail-track">
            <span
              style={{ width: `${Math.min(1, fraction) * 100}%`, background: color ?? primary }}
            />
          </span>
        </span>
      ))}
    </span>
  );
}

function ranked(rows: readonly { label: string; count: number }[], color: string) {
  const maximum = Math.max(1, ...rows.map(({ count }) => count));
  return rows.map(({ label, count }) => ({
    label,
    value: count,
    fraction: count / maximum,
    color,
  }));
}

function Composition({
  rows,
}: {
  rows: readonly { label: string; value: number; color: string }[];
}) {
  const total = rows.reduce((sum, { value }) => sum + value, 0);
  return (
    <span className="comparison-thumbnail-composition">
      <span className="comparison-thumbnail-segments">
        {total > 0 &&
          rows.map(({ label, value, color }) => (
            <span key={label} style={{ width: `${(value / total) * 100}%`, background: color }} />
          ))}
      </span>
      <Metrics
        entries={rows.map(({ label, value, color }) => ({ label, value: count(value), color }))}
      />
    </span>
  );
}

function Plot({
  columns = [],
  colors = [],
  lines = [],
  stacked = true,
  reference,
  horizontal = false,
  stepAfter = false,
  timestamps,
  definitions,
}: {
  columns?: readonly PlotColumn[];
  colors?: readonly string[];
  lines?: readonly PlotSeries[];
  stacked?: boolean;
  reference?: number;
  horizontal?: boolean;
  stepAfter?: boolean;
  timestamps?: readonly number[];
  definitions?: ReactNode;
}) {
  const width = 232;
  const height = 76;
  const inset = 5;
  const size = Math.max(columns.length, ...lines.map(({ values }) => values.length), 1);
  const band = ((horizontal ? height : width) - 2 * inset) / size;
  const thickness = Math.min(horizontal ? 16 : 31, band * 0.73);
  const values = [
    ...columns.flatMap(({ values }) =>
      stacked ? [values.reduce((sum, value) => sum + value, 0)] : values,
    ),
    ...lines.flatMap(({ values }) => values.flatMap((value) => (value === null ? [] : [value]))),
  ];
  const largest = Math.max(1, reference ?? 0, ...values);
  const length = (value: number) =>
    (Math.max(0, value) / largest) * ((horizontal ? width : height) - 3 * inset);
  const y = (value: number) => height - inset - length(value);
  const x = (index: number) => {
    const first = timestamps?.[0];
    const last = timestamps?.at(-1);
    if (first != null && last != null && last > first)
      return inset + ((timestamps![index] - first) / (last - first)) * (width - 2 * inset);
    return inset + band * (index + 0.5);
  };
  return (
    <svg className="comparison-thumbnail-plot" viewBox={`0 0 ${width} ${height}`} focusable="false">
      {definitions && <defs>{definitions}</defs>}
      <g className="comparison-thumbnail-grid">
        {[0.1, 0.38, 0.67, 0.94].map((step) =>
          horizontal ? (
            <line key={step} x1={width * step} x2={width * step} y1="5" y2={height - 5} />
          ) : (
            <line key={step} x1="5" x2={width - 5} y1={height * step} y2={height * step} />
          ),
        )}
      </g>
      {columns.map(({ values }, index) => {
        let offset = 0;
        const breadth = stacked ? thickness : thickness / values.length;
        return values.map((value, series) => {
          const extent = length(value);
          const start =
            inset + band * (index + 0.5) - thickness / 2 + (stacked ? 0 : series * breadth);
          const rect = horizontal
            ? {
                x: inset + offset,
                y: start,
                width: extent,
                height: breadth,
              }
            : {
                x: start,
                y: height - inset - offset - extent,
                width: breadth,
                height: extent,
              };
          if (stacked) offset += extent;
          return (
            extent > 0 && <rect key={`${index}-${series}`} {...rect} fill={colors[series]} rx={1} />
          );
        });
      })}
      {reference !== undefined && (
        <line
          x1={inset}
          x2={width - inset}
          y1={y(reference)}
          y2={y(reference)}
          stroke={muted}
          strokeDasharray="3 3"
        />
      )}
      {lines.map(({ values, color, dash, dots }) => {
        let newSegment = true;
        const path = values
          .map((value, index) => {
            if (value === null) {
              newSegment = true;
              return "";
            }
            const nextX = x(index);
            const nextY = y(value);
            const command = newSegment
              ? `M${nextX},${nextY}`
              : stepAfter
                ? `H${nextX}V${nextY}`
                : `L${nextX},${nextY}`;
            newSegment = false;
            return command;
          })
          .join(" ");
        return (
          <g key={color}>
            {dots !== "hollow" && (
              <path
                d={path}
                fill="none"
                stroke={color}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={dash}
              />
            )}
            {(dots || values.filter((value) => value !== null).length === 1) &&
              values.map((value, index) =>
                value === null ? null : (
                  <circle
                    key={index}
                    cx={x(index)}
                    cy={y(value)}
                    r={2.6}
                    fill={dots === "hollow" ? "var(--surface)" : color}
                    stroke={dots === "hollow" ? muted : "var(--surface)"}
                    strokeWidth="1"
                  />
                ),
              )}
          </g>
        );
      })}
    </svg>
  );
}

function Empty() {
  return <span className="comparison-thumbnail-empty">Sem dados na prévia</span>;
}

function Illustrative({ children }: { children: ReactNode }) {
  return (
    <span className="comparison-thumbnail-illustrative">
      <span aria-hidden="true">{children}</span>
      <span>Prévia ilustrativa</span>
    </span>
  );
}

function TrendSketch({ color = primary }: { color?: string }) {
  return (
    <svg className="comparison-thumbnail-plot" viewBox="0 0 232 76" focusable="false">
      <path d="M5 15H227M5 40H227M5 66H227" className="comparison-thumbnail-grid" />
      <path
        d="M8 58L54 36L91 45L140 24L182 29L224 14"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RepassePreview({ aggregates }: Pick<Props, "aggregates">) {
  const id = useId();
  const rows = aggregates.repasseByMonth.slice(-maxPoints);
  if (!rows.length) return <Empty />;
  const loading = `${id}-loading`;
  const direct = `${id}-direct`;
  const net = `${id}-net`;
  return (
    <Plot
      columns={rows.map((row) => ({
        values: [row.carregamentoExcelsior, row.premioDireto, row.pisCofins],
      }))}
      colors={[`url(#${loading})`, `url(#${direct})`, warning]}
      lines={[
        { values: rows.map((row) => row.excelsiorLiquido), color: `url(#${net})`, dots: "solid" },
      ]}
      reference={REPASSE_RULES.FIXO_SUPLEMENTAR_PISO}
      definitions={
        <>
          <linearGradient id={loading} x2="0" y2="1">
            <stop stopColor={primary} />
            <stop offset="1" stopColor={primary} stopOpacity="0.65" />
          </linearGradient>
          <linearGradient id={direct} x2="0" y2="1">
            <stop stopColor={success} />
            <stop offset="1" stopColor={success} stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id={net}>
            <stop stopColor={info} />
            <stop offset="1" stopColor={primary} />
          </linearGradient>
        </>
      }
    />
  );
}

const mesh = nationalMesh as GeographicShape[];
const mapBounds = fitMapBounds(meshBounds(mesh), 1.7, 1.07).join(" ");

function GeographyPreview({ aggregates }: Pick<Props, "aggregates">) {
  const id = useId();
  const active = geographicScopeMask(resolveContractStates("geography"));
  const regions = mesh.map(([code, path]) => ({
    code,
    path,
    value: aggregates.geography?.cells[code]?.[active]?.insured ?? null,
  }));
  const maximum = Math.max(0, ...regions.map(({ value }) => value ?? 0));
  return (
    <span className="geo-intelligence comparison-thumbnail-map">
      <svg viewBox={mapBounds} focusable="false">
        <defs>
          <pattern
            id={id}
            patternUnits="userSpaceOnUse"
            width="140"
            height="140"
            patternTransform="rotate(45)"
          >
            <path d="M0 0v140" stroke="var(--geo-hatch)" strokeWidth="26" />
          </pattern>
        </defs>
        {regions.map(({ code, path, value }) => (
          <g key={code}>
            <path
              d={path}
              data-geo-code={code}
              fill={`var(--geo-fill-${geographicFillLevel(value, maximum)})`}
              fillRule="evenodd"
              stroke="var(--geo-line)"
              strokeWidth=".55"
              vectorEffect="non-scaling-stroke"
            />
            {value === null && <path d={path} fill={`url(#${id})`} fillRule="evenodd" />}
          </g>
        ))}
      </svg>
    </span>
  );
}

function HistoryPreview({
  positions,
  delinquency,
}: {
  positions: Props["positions"];
  delinquency: boolean;
}) {
  if (!positions)
    return (
      <Illustrative>
        <TrendSketch />
      </Illustrative>
    );
  const rows = portfolioPlotRows(
    positions.slice(-maxPoints).map((position) => ({
      ...position,
      rate: positionDelinquencyRate(position),
    })),
    delinquency,
  );
  if (!rows.some(({ certified, legacy }) => certified !== null || legacy !== null))
    return <Empty />;
  return (
    <Plot
      timestamps={rows.map((row) => row.timestamp)}
      lines={[
        { values: rows.map((row) => row.certified), color: primary, dots: "solid" },
        { values: rows.map((row) => row.legacy), color: muted, dots: "hollow" },
      ]}
    />
  );
}

function AuditPreview({ id, rateAudit, recurrenceAudit, recurrence, aggregates }: Props) {
  if (id === "inconsistencyRate") {
    const summary = rateAudit?.total;
    const trend = buildAuditTrend(
      (rateAudit?.periods ?? [])
        .slice(-maxPoints)
        .map(({ period, ratePercent }) => ({ period, value: ratePercent })),
    );
    const body = (
      <span className="comparison-thumbnail-metrics-plot">
        <Metrics
          entries={[
            {
              label: "Taxa",
              value: summary?.ratePercent != null ? percent.format(summary.ratePercent) + "%" : "—",
            },
            { label: "Com achado", value: count(summary?.audited ? summary.inconsistent : null) },
            { label: "Auditadas", value: count(summary?.validRuns ? summary.audited : null) },
            { label: "Achados / apólice", value: count(summary?.findingsPerAudit ?? null) },
          ]}
        />
        {summary ? (
          trend.observed > 0 && (
            <Plot lines={[{ values: trend.rows.map((row) => row.value), color: primary }]} />
          )
        ) : (
          <TrendSketch />
        )}
      </span>
    );
    return summary ? body : <Illustrative>{body}</Illustrative>;
  }
  const rowLabels = (recurrenceAudit?.types ?? [])
    .filter(({ total }) => total > 0)
    .toSorted(
      (left, right) => right.total - left.total || left.type.localeCompare(right.type, "pt-BR"),
    )
    .slice(0, 4);
  if (recurrenceAudit || aggregates.observedIssuances) {
    const entries = [
      { label: "Reincidências", value: count(recurrenceAudit?.total ?? null) },
      { label: "Execuções", value: count(recurrenceAudit?.runs ?? null) },
    ];
    if (recurrenceAudit?.runs === 0) return <Empty />;
    const trend = buildAuditTrend(
      (recurrenceAudit?.periods ?? [])
        .slice(-maxPoints)
        .map(({ period, total }) => ({ period, value: total })),
    );
    const body = (
      <span className="comparison-thumbnail-split">
        <span className="comparison-thumbnail-metrics-plot">
          <Metrics entries={entries} />
          {recurrenceAudit ? (
            trend.observed > 0 && (
              <Plot lines={[{ values: trend.rows.map((row) => row.value), color: primary }]} />
            )
          ) : (
            <TrendSketch />
          )}
        </span>
        <span className="comparison-thumbnail-list">
          {rowLabels.length ? (
            rowLabels.map(({ type, total }) => (
              <span key={type}>
                <span>{type === "other" ? "Outros tipos" : type}</span>
                <strong>{count(total)}</strong>
              </span>
            ))
          ) : (
            <span>Ocorrências por tipo</span>
          )}
        </span>
      </span>
    );
    return recurrenceAudit ? body : <Illustrative>{body}</Illustrative>;
  }
  if (!recurrence) return <Empty />;
  return (
    <Metrics
      entries={[
        { label: "Reincidências", value: count(recurrence.total) },
        { label: "Execuções", value: count(recurrence.runs) },
        { label: "Tipos", value: count(recurrence.tiposConhecidos) },
      ]}
    />
  );
}

function ReceiptPreview({ aggregates }: Pick<Props, "aggregates">) {
  const month = aggregates.financialEvidence?.asOf.slice(0, 7);
  const row =
    aggregates.receiptComparison?.find((sample) => sample.month === month) ??
    aggregates.receiptComparison?.[0];
  if (!row) return <Empty />;
  const lines = [
    { values: row.curve.map((point) => point.initialUsdCents), color: muted, dash: "2 4" },
    { values: row.curve.map((point) => point.revisedUsdCents), color: primary, dash: "7 4" },
    { values: row.curve.map((point) => point.realizedUsdCents), color: "var(--chart-2)" },
  ].filter(({ values }) => values.some((value) => value !== null));
  const usd = (value: number | null | undefined) => (value == null ? "—" : money(value / 100));
  return (
    <span className="comparison-thumbnail-metrics-plot">
      <Metrics
        entries={[
          { label: "Inicial", value: usd(row.initial?.usdCents) },
          { label: "Projetado", value: usd(row.revised?.usdCents), color: primary },
          { label: "Restante", value: usd(row.remaining?.usdCents) },
          { label: "Realizado", value: usd(row.cohort?.realizedUsdCents) },
        ]}
      />
      {lines.length > 0 && <Plot lines={lines} stepAfter />}
    </span>
  );
}

function CoveragePreview({ aggregates }: Pick<Props, "aggregates">) {
  const rows = new Map<string, number[]>();
  const states = resolveContractStates("coveragePremium");
  for (const row of states.flatMap((state) => aggregates.coveragePremiumsByState[state])) {
    const key =
      row.code?.trim() ||
      row.coverage
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .trim()
        .toLocaleUpperCase("pt-BR")
        .replace(/\s+/g, " ");
    const [excelsior, ole, brokerage] = rows.get(key) ?? [0, 0, 0];
    rows.set(key, [excelsior + row.excelsiorUsd, ole + row.oleUsd, brokerage + row.brokerageUsd]);
  }
  const columns = [...rows.values()]
    .map((values) => ({
      values,
      total: values.reduce((sum, value) => sum + value, 0),
    }))
    .filter(({ total }) => total > 0)
    .sort((left, right) => right.total - left.total)
    .slice(0, 5);
  return columns.length ? (
    <Plot columns={columns} colors={[primary, success, warning]} horizontal />
  ) : (
    <Empty />
  );
}

function CollectionPreview({ id, aggregates }: Props) {
  const aging = id === "collectionAging";
  const source = aggregates.financialEvidence?.collection;
  const rows = aging
    ? COLLECTION_AGE_RANGES.map((label, index) => ({
        label,
        count: source?.aging.bands[index]?.obligations ?? 0,
      }))
    : Object.entries(source?.funnel.stages ?? {}).map(([key, bucket]) => ({
        label: COLLECTION_STAGES[key as keyof typeof COLLECTION_STAGES],
        count: bucket.obligations,
      }));
  if (source) {
    const status = aging ? source.aging.status : source.funnel.status;
    return status === "unavailable" ? <Empty /> : <Ranking rows={ranked(rows, primary)} />;
  }
  const data = summarizeDocumentaryCollection(aggregates.documentaryCollection, bounds);
  const legacy = aging
    ? COLLECTION_AGE_RANGES.map((label, index) => ({ label, count: data.aging[index] ?? 0 }))
    : Object.entries(data.stages).map(([stage, count]) => ({
        label: COLLECTION_STAGES[stage as keyof typeof COLLECTION_STAGES],
        count,
      }));
  return legacy.some((row) => row.count > 0) ? (
    <Ranking rows={ranked(legacy, primary)} />
  ) : (
    <Empty />
  );
}

function CohortPreview({ aggregates }: Pick<Props, "aggregates">) {
  const acquisitions = aggregates.financialEvidence?.insuredPayments?.acquisitions;
  if (!acquisitions?.days.length) return <Empty />;
  const periods = 5;
  const rows = buildCohortMatrix({
    days: acquisitions.days,
    activity: acquisitions.activity,
    referenceMonth: aggregates.financialHealth.referenceDate.slice(0, 7),
    periods,
  }).slice(-4);
  if (!rows.length) return <Empty />;
  return (
    <span className="comparison-thumbnail-matrix">
      {["Coorte", "Aquisições", ...Array.from({ length: periods }, (_, i) => `M${i}`)].map(
        (label) => (
          <strong key={label}>{label}</strong>
        ),
      )}
      {rows.map(({ month, insuredCount, cells }) => (
        <span className="comparison-thumbnail-matrix-row" key={month}>
          <span>
            {month.slice(5)}/{month.slice(2, 4)}
          </span>
          <strong>{count(insuredCount)}</strong>
          {cells.map((cell, index) => (
            <span key={index}>
              {cell.status === "entry" || cell.status === "observed"
                ? percent.format(cell.percent) + "%"
                : cell.status === "unknown"
                  ? "–"
                  : ""}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

const issuanceColors = {
  apolices: primary,
  endossoAFatura: "var(--chart-2)",
  endossoACorrecao: "var(--chart-3)",
  endossoC: "var(--chart-4)",
  endossoB: "var(--chart-5)",
  endossoD: muted,
};

function PaymentTimePreview({ aggregates }: Pick<Props, "aggregates">) {
  const source = aggregates.financialEvidence?.paymentTime;
  if (!source) return <Empty />;
  const { months, summary } = derivePaymentTime(source);
  if (summary.meanDays === null) return <Empty />;
  const values = months.slice(-maxPoints).map(({ meanDays }) => meanDays);
  const duration = (value: number | null) => value === null ? "—" : percent.format(value) + " dias";

  return (
    <span className="comparison-thumbnail-composite">
      <Metrics entries={[
        { label: "TMP", value: duration(summary.meanDays) },
        { label: "Mediana", value: duration(summary.medianDays) },
      ]} />
      {values.some((value) => value !== null) && <Plot
        lines={[{ values, color: primary, dots: "solid" }]}
      />}
    </span>
  );
}

function ThumbnailContent(props: Props) {
  const { id, aggregates, positions } = props;
  const profile = aggregates.portfolioProfile;
  switch (id) {
    case "inconsistencyRate":
    case "recurrence":
      return <AuditPreview {...props} />;
    case "repasse":
      return <RepassePreview aggregates={aggregates} />;
    case "geography":
      return <GeographyPreview aggregates={aggregates} />;
    case "portfolioHistory":
    case "delinquencyHistory":
      return <HistoryPreview positions={positions} delinquency={id === "delinquencyHistory"} />;
    case "cashForecast":
      return <ReceiptPreview aggregates={aggregates} />;
    case "paymentTime":
      return <PaymentTimePreview aggregates={aggregates} />;
    case "collection":
    case "collectionAging":
      return <CollectionPreview {...props} />;
    case "coveragePremium":
      return <CoveragePreview aggregates={aggregates} />;
    case "cohorts":
      return <CohortPreview aggregates={aggregates} />;
    case "portfolioStatus": {
      const states = resolveContractStates("portfolioStatus");
      const { activePolicies, suspendedPolicies, cancelledPolicies } = aggregates.portfolioStatus;
      const { rows } = profile
        ? summarizePortfolioStatus(profile, states, null)
        : {
            rows: [activePolicies, suspendedPolicies, cancelledPolicies].map((count, index) => ({
              state: CONTRACT_STATES[index],
              count,
            })),
          };
      const styles = {
        ATIVA: { label: "Ativas", color: success },
        SUSPENSA: { label: "Suspensas", color: "var(--comparison-thumbnail-violet)" },
        CANCELADA: { label: "Canceladas", color: destructive },
      };
      return (
        <Composition rows={rows.map(({ state, count }) => ({ ...styles[state], value: count }))} />
      );
    }
    case "ageDistribution": {
      const states = resolveContractStates("ageDistribution");
      const data = profile
        ? summarizePortfolioAge(profile, states, null).buckets
        : buildDynamicAgeHistogram(
            aggregates.policyAges.filter((row) => states.includes(row.state)).map((row) => row.age),
          );
      return data.length ? (
        <Plot columns={data.map((row) => ({ values: [row.count] }))} colors={[info]} />
      ) : (
        <Empty />
      );
    }
    case "professions": {
      const states = resolveContractStates("professions");
      const rows = profile && summarizePortfolioProfessions(profile, states, null).rows.slice(0, 5);
      return rows?.length ? (
        <Ranking
          rows={rows.map(({ label, count, share }) => ({
            label,
            value: count,
            fraction: share,
            color: label === "Não informado" ? muted : info,
          }))}
        />
      ) : (
        <Empty />
      );
    }
    case "beneficiaries": {
      const summary = summarizeBeneficiaryRelations(
        aggregates.beneficiaryRelationsByState,
        resolveContractStates("beneficiaries"),
      );
      return summary.eligiblePolicies ? (
        <span className="comparison-thumbnail-split">
          <Ranking
            caption="Beneficiários"
            rows={summary.beneficiaries.slice(0, 3).map((row) => ({
              label: row.label,
              value: row.count,
              fraction: row.share,
              color: primary,
            }))}
          />
          <Ranking
            caption="Apólices"
            rows={summary.policies.slice(0, 3).map((row) => ({
              label: row.label,
              value: row.count,
              fraction: row.share,
              color: info,
            }))}
          />
        </span>
      ) : (
        <Empty />
      );
    }
    case "financialHealth": {
      const health = aggregates.financialHealth;
      return (
        <Metrics
          entries={[
            { label: "Em conformidade", value: count(health.compliantContracts), color: success },
            { label: "Em atraso", value: count(health.lateContracts), color: warning },
            {
              label: "Inadimplentes",
              value: count(health.delinquentContracts),
              color: destructive,
            },
          ]}
        />
      );
    }
    case "retention": {
      const risk = aggregates.insuredRisk;
      return risk ? (
        <Composition
          rows={[
            { label: "Regulares", value: risk.regular, color: info },
            { label: "Em atraso", value: risk.late, color: "var(--color-amber-500)" },
            { label: "Pré-suspensão", value: risk.preSuspension, color: destructive },
          ]}
        />
      ) : (
        <Empty />
      );
    }
    case "ltv": {
      const ltv = aggregates.financialEvidence?.insuredPayments?.ltv;
      return ltv?.insuredCount ? (
        <span className="comparison-thumbnail-metrics-plot">
          <Metrics
            entries={[
              { label: "LTV acumulado", value: money(ltv.totalUsdCents / 100) },
              { label: "Segurados", value: count(ltv.insuredCount) },
            ]}
          />
          <Plot
            horizontal
            colors={[info]}
            columns={ltv.bands.map(({ insuredCount }) => ({ values: [insuredCount] }))}
          />
        </span>
      ) : (
        <Empty />
      );
    }
    case "corrections": {
      const { correctionsByPolicy } = aggregates;
      const data = aggregates.observedIssuances
        ? deriveOperationalCorrections(correctionsByPolicy, bounds, undefined, "all").buckets
        : buildDynamicHistogram(correctionsByPolicy.map((row) => row.correctionMonths.length));
      return data.length ? (
        <Plot columns={data.map((row) => ({ values: [row.count] }))} colors={[primary]} />
      ) : (
        <Empty />
      );
    }
    case "issuances": {
      if (aggregates.observedIssuances) {
        const { series, categories } = deriveOperationalIssuance(
          aggregates.observedIssuances.months,
          bounds,
          "month",
          "all",
          "all",
        );
        const rows = series.slice(-maxPoints);
        return rows.length ? (
          <Plot
            columns={rows.map((row) => ({ values: categories.map((category) => row[category]) }))}
            colors={categories.map((category) => issuanceColors[category])}
            lines={
              categories.length > 1 && rows.length > 1
                ? [{ values: rows.map((row) => row.total), color: foreground }]
                : []
            }
          />
        ) : (
          <Empty />
        );
      }
      const rows = aggregates.issuancesByMonth.slice(-maxPoints);
      return rows.length ? (
        <Plot
          stacked={false}
          colors={[primary, info, destructive, warning]}
          columns={rows.map((row) => ({
            values: [row.apolices, row.endossoAFatura, row.endossoACorrecao, row.endossoC],
          }))}
        />
      ) : (
        <Empty />
      );
    }
  }
}

export const ComparisonChartThumbnail = memo(function ComparisonChartThumbnail(props: Props) {
  return (
    <span data-thumbnail={props.id} className="comparison-chart-thumbnail">
      <ThumbnailContent {...props} />
    </span>
  );
});
