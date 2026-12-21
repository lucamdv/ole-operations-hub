import { Search } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { ResponsiveContainer } from "@/components/charts/in-view-container";
import type { PortfolioState } from "@/lib/analytics/contract-scope";
import {
  selectProfessionRows,
  summarizePortfolioAge,
  summarizePortfolioProfessions,
  summarizePortfolioStatus,
  type PortfolioProfile,
  type PortfolioProfileBounds,
  type ProfessionLimit,
} from "@/lib/analytics/portfolio-profile-summary";
import { formatInt } from "@/lib/format";
import { AnalyticsDataTable } from "./analytics-data-table";
import { useAnalyticsInsuredProfile } from "@/hooks/use-analytics";

interface ScopeProps {
  profile: PortfolioProfile;
  states: readonly PortfolioState[];
  settingsKey?: string;
}

const fieldClass =
  "min-h-11 min-w-0 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const captionClass = "text-xs leading-5 text-muted-foreground";
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const years = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const uncoveredPolicies = (count: number) =>
  `${formatInt(count)} ${count === 1 ? "apólice" : "apólices"} sem identidade válida`;

function usePanelPreference<T extends string>(
  key: string | undefined,
  fallback: T,
  options: readonly T[],
) {
  const [setting, setSetting] = useState<{ key: string | undefined; value: T }>(() => ({
    key,
    value: readPanelPreference(key, fallback, options),
  }));
  const value = setting.key === key ? setting.value : readPanelPreference(key, fallback, options);

  function save(next: T) {
    setSetting({ key, value: next });
    if (!key) return;
    try {
      localStorage.setItem(key, next);
    } catch {
      // An unavailable browser store does not prevent filtering on the current page.
    }
  }

  return [options.includes(value) ? value : fallback, save] as const;
}

function readPanelPreference<T extends string>(
  key: string | undefined,
  fallback: T,
  options: readonly T[],
) {
  if (key) {
    try {
      const value = localStorage.getItem(key) as T | null;
      if (value && options.includes(value)) return value;
    } catch {
      // The server and browser privacy modes can lack access to localStorage.
    }
  }
  return fallback;
}

function useCoverage(profile: PortfolioProfile, key?: string) {
  return usePanelPreference(key ? `${key}:coverage` : undefined, "", [
    "",
    ...profile.coverages.map(({ id }) => id),
  ]);
}

function CoverageField({
  profile,
  value,
  onChange,
}: {
  profile: PortfolioProfile;
  value: string;
  onChange: (value: string) => void;
}) {
  if (profile.coverages.length === 0) return null;
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">
      Cobertura
      <select
        className={`${fieldClass} max-w-full sm:max-w-[16rem]`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Todas as coberturas</option>
        {profile.coverages.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

function PositionDate({ date }: { date: string }) {
  return (
    <span>
      Posição em <time dateTime={date}>{date.split("-").reverse().join("/")}</time>
    </span>
  );
}

function EmptyScope({ noSelection, children }: { noSelection: boolean; children: ReactNode }) {
  return (
    <p className="grid min-h-28 place-items-center px-3 text-center text-xs text-muted-foreground">
      {noSelection ? "Nenhuma situação selecionada." : children}
    </p>
  );
}

const STATUS_STYLE: Record<PortfolioState, { label: string; color: string }> = {
  ATIVA: { label: "Ativas", color: "bg-success" },
  SUSPENSA: { label: "Suspensas", color: "bg-violet-600 dark:bg-violet-400" },
  CANCELADA: { label: "Canceladas", color: "bg-destructive" },
};

export function PortfolioStatusContent({ profile, states, settingsKey }: ScopeProps) {
  const [coverage, setCoverage] = useCoverage(profile, settingsKey);
  const scope = [
    states.length
      ? states.map((state) => STATUS_STYLE[state].label).join(", ")
      : "Sem situações selecionadas",
    profile.coverages.find(({ id }) => id === coverage)?.label ?? "Todas as coberturas",
    "Posição em " + profile.referenceDate,
  ];
  const { rows, total } = summarizePortfolioStatus(profile, states, coverage || null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={captionClass}>
            <PositionDate date={profile.referenceDate} />
          </p>
          <p className="mt-1 text-sm" aria-live="polite">
            <strong className="mr-1 text-2xl font-semibold tabular-nums tracking-tight">
              {formatInt(total)}
            </strong>
            {total === 1 ? "apólice no escopo" : "apólices no escopo"}
          </p>
        </div>
        <CoverageField profile={profile} value={coverage} onChange={setCoverage} />
      </div>

      <AnalyticsDataTable
        table={{
          title: "Situação das apólices",
          scope,
          columns: ["Situação", "Apólices", "Participação (%)"],
          rows: rows.map(({ state, count, share }) => [
            STATUS_STYLE[state].label,
            count,
            share * 100,
          ]),
        }}
      />
      {total > 0 ? (
        <>
          <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {rows
              .filter(({ count }) => count > 0)
              .map(({ state, share }) => (
                <div
                  key={state}
                  className={STATUS_STYLE[state].color}
                  style={{ width: `${share * 100}%` }}
                />
              ))}
          </div>
          <dl
            className="grid gap-3 sm:grid-cols-3"
            aria-label="Distribuição por situação contratual"
          >
            {rows.map(({ state, count, share }) => (
              <div
                key={state}
                className="flex items-baseline justify-between gap-3 border-b border-border/70 pb-2 sm:block sm:border-b-0 sm:pb-0"
              >
                <dt className="flex items-center gap-2 text-xs font-medium">
                  <span className={`size-2 shrink-0 rounded-full ${STATUS_STYLE[state].color}`} />
                  {STATUS_STYLE[state].label}
                </dt>
                <dd className="flex flex-wrap items-baseline gap-x-2 sm:mt-1">
                  <strong className="text-lg font-semibold tabular-nums">{formatInt(count)}</strong>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {percent.format(share)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          <p className={captionClass}>
            A situação contratual da apólice pode continuar ativa com parcelas em atraso ou
            inadimplentes.
          </p>
        </>
      ) : (
        <EmptyScope noSelection={!states.length}>
          Nenhuma apólice no recorte de cobertura e situação.
        </EmptyScope>
      )}
    </div>
  );
}

const AGE_RANGES = [
  { key: "all", label: "Todas as idades", range: undefined },
  { key: "under30", label: "Até 29 anos", range: { min: 0, max: 29 } },
  { key: "30to39", label: "30 a 39 anos", range: { min: 30, max: 39 } },
  { key: "40to49", label: "40 a 49 anos", range: { min: 40, max: 49 } },
  { key: "50to59", label: "50 a 59 anos", range: { min: 50, max: 59 } },
  { key: "60to69", label: "60 a 69 anos", range: { min: 60, max: 69 } },
  { key: "from70", label: "70 anos ou mais", range: { min: 70, max: 120 } },
] as const;
const AGE_UNITS = ["count", "share"] as const;

export function PortfolioAgeContent({
  profile, states, settingsKey, thresholdDays,
}: ScopeProps & { thresholdDays: number }) {
  const [coverage, setCoverage] = useCoverage(profile, settingsKey);
  const [ageRange, setAgeRange] = usePanelPreference(
    settingsKey ? `${settingsKey}:ageRange` : undefined,
    "all",
    AGE_RANGES.map(({ key }) => key),
  );
  const [unit, setUnit] = usePanelPreference(
    settingsKey ? `${settingsKey}:unit` : undefined,
    "count",
    AGE_UNITS,
  );
  const captionId = useId();
  const insured = useAnalyticsInsuredProfile(thresholdDays, profile.referenceDate, {
    states, coverage: coverage || null, from: null, to: null,
  });
  const ageProfile = {
    ...profile, ages: insured.data && states[0]
      ? [{ ...insured.data.age, state: states[0], coverage: coverage || null }]
      : [],
  };
  const { total, known, missing, visible, mean, median, buckets } = summarizePortfolioAge(
    ageProfile,
    states,
    coverage || null,
    AGE_RANGES.find(({ key }) => key === ageRange)?.range,
  );
  const percentage = unit === "share";
  const scope = [
    states.length
      ? states.map((state) => STATUS_STYLE[state].label).join(", ")
      : "Sem situações selecionadas",
    profile.coverages.find(({ id }) => id === coverage)?.label ?? "Todas as coberturas",
    AGE_RANGES.find(({ key }) => key === ageRange)?.label ?? "Todas as idades",
    "Posição em " + profile.referenceDate,
    `${visible} na faixa · ${known} com idade de ${total} segurados com identidade válida`,
  ];

  return (
    <div className="space-y-3" data-analytics-pending={insured.data ? undefined : true}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <CoverageField profile={profile} value={coverage} onChange={setCoverage} />
          <label className="flex flex-col gap-1 text-xs font-medium">
            Faixa etária
            <select
              className={fieldClass}
              value={ageRange}
              onChange={(event) => setAgeRange(event.target.value as typeof ageRange)}
            >
              {AGE_RANGES.map(({ key, label }) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-xs font-medium">
          Exibir
          <select
            className={fieldClass}
            value={unit}
            onChange={(event) => setUnit(event.target.value as typeof unit)}
          >
            <option value="count">Quantidade</option>
            <option value="share">Percentual</option>
          </select>
        </label>
      </div>

      <div
        className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-y border-border/70 py-2"
        aria-live="polite"
      >
        <p className={captionClass}>
          <PositionDate date={profile.referenceDate} />
        </p>
        <p className="text-xs">
          <strong className="font-semibold tabular-nums">
            {formatInt(known)} de {formatInt(total)}
          </strong>{" "}
          com idade válida
        </p>
        {missing > 0 && <p className={captionClass}>{formatInt(missing)} sem data válida</p>}
        {!!insured.data?.policiesWithoutIdentity && (
          <p className={captionClass}>{uncoveredPolicies(insured.data.policiesWithoutIdentity)}</p>
        )}
        {ageRange !== "all" && (
          <p className={captionClass}>{formatInt(visible)} na faixa selecionada</p>
        )}
        {insured.data && <AnalyticsDataTable
          table={{
            title: "Idade por segurado",
            scope,
            columns: ["Faixa etária", percentage ? "Participação (%)" : "Segurados"],
            rows: buckets.map(({ label, count, share }) => [
              label,
              percentage ? share * 100 : count,
            ]),
          }}
        />}
        {mean !== null && (
          <p className="text-xs">
            Média <strong className="font-semibold tabular-nums">{years.format(mean)} anos</strong>
          </p>
        )}
        {median !== null && (
          <p className="text-xs">
            Mediana{" "}
            <strong className="font-semibold tabular-nums">{years.format(median)} anos</strong>
          </p>
        )}
      </div>

      {insured.isPending || insured.isError ? (
        <p className={captionClass} role="status">{insured.isError ? "Não foi possível carregar o perfil por segurado." : "Carregando perfil por segurado…"}</p>
      ) : buckets.length > 0 ? (
        <figure aria-describedby={captionId}>
          <div className="h-48 w-full min-w-0 sm:h-60" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buckets} margin={{ top: 8, right: 7, bottom: 4, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickMargin={6}
                />
                <YAxis
                  width={40}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={percentage}
                  tickFormatter={(value: number) =>
                    percentage ? percent.format(value) : formatInt(value)
                  }
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                  contentStyle={{
                    background: "var(--background)",
                    borderColor: "var(--border)",
                    borderRadius: 8,
                    color: "var(--foreground)",
                    fontSize: 12,
                  }}
                  labelFormatter={(label) => `${label} anos`}
                  formatter={(value, _name, item) => {
                    const data = item.payload as (typeof buckets)[number];
                    return [
                      `${formatInt(Number(data.count))} (${percent.format(data.share)})`,
                      "Segurados",
                    ];
                  }}
                />
                <Bar
                  dataKey={unit}
                  name="Segurados"
                  fill="var(--info)"
                  maxBarSize={62}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <figcaption id={captionId} className={captionClass}>
            {percentage
              ? "Participação sobre os segurados com idade válida no recorte."
              : "Segurados por faixa de idade em anos completos."}
          </figcaption>
          <table className="sr-only">
            <caption>Distribuição etária no recorte selecionado</caption>
            <thead>
              <tr>
                <th scope="col">Faixa (anos)</th>
                <th scope="col">Segurados</th>
                <th scope="col">Participação</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map(({ label, count, share }) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{formatInt(count)}</td>
                  <td>{percent.format(share)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
      ) : (
        <EmptyScope noSelection={!states.length}>
          {total === 0
            ? "Nenhum segurado com identidade válida neste recorte."
            : known === 0
              ? "Nenhuma idade válida no recorte."
              : "Nenhum segurado na faixa etária selecionada."}
        </EmptyScope>
      )}
    </div>
  );
}

const RANK_OPTIONS = ["5", "10", "20", "all"] as const;

export function PortfolioProfessionsPanel({
  profile,
  states,
  settingsKey,
  bounds,
  thresholdDays,
}: ScopeProps & { bounds?: PortfolioProfileBounds; thresholdDays: number }) {
  const [coverage, setCoverage] = useCoverage(profile, settingsKey);
  const [query, setQuery] = useState("");
  const [rank, setRank] = usePanelPreference(
    settingsKey ? `${settingsKey}:rank` : undefined,
    "10",
    RANK_OPTIONS,
  );
  const insured = useAnalyticsInsuredProfile(thresholdDays, profile.referenceDate, {
    states, coverage: coverage || null, from: bounds?.from ?? null, to: bounds?.to ?? null,
  });
  const scopedProfile = {
    ...profile,
    professions: insured.data && states[0]
      ? [{ ...insured.data.profession, state: states[0], coverage: coverage || null, coverageStartMonth: null }]
      : [],
    professionLabels: insured.data?.professionLabels ?? {},
  };
  const summary = summarizePortfolioProfessions(scopedProfile, states, coverage || null);
  const limit = rank === "all" ? "all" : (Number(rank) as ProfessionLimit);
  const rows = selectProfessionRows(summary.rows, query, limit);
  const subtotal = rows.reduce((sum, { count }) => sum + count, 0);
  const from = bounds?.from?.slice(0, 7);
  const to = bounds?.to?.slice(0, 7);
  const coverageStartScope =
    from || to
      ? `${from ? formatMonth(from) : "Início da série"} a ${to ? formatMonth(to) : "fim da série"}`
      : null;

  return (
    <div className="space-y-3" data-analytics-pending={insured.data ? undefined : true}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-end gap-3">
          <CoverageField profile={profile} value={coverage} onChange={setCoverage} />
          <label className="flex max-w-full flex-col gap-1 text-xs font-medium">
            Buscar profissão
            <span className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="search"
                className={`${fieldClass} w-full pl-8`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </span>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-xs font-medium">
          Ranking
          <select
            className={fieldClass}
            value={rank}
            onChange={(event) => setRank(event.target.value as typeof rank)}
          >
            <option value="5">Top 5</option>
            <option value="10">Top 10</option>
            <option value="20">Top 20</option>
            <option value="all">Completo</option>
          </select>
        </label>
      </div>

      <div
        className="flex flex-wrap gap-x-3 gap-y-1 border-b border-border/70 pb-2 text-xs"
        aria-live="polite"
      >
        <strong className="font-semibold tabular-nums">{formatInt(summary.total)} segurados</strong>
        {!!insured.data?.policiesWithoutIdentity && (
          <span className="text-muted-foreground">{uncoveredPolicies(insured.data.policiesWithoutIdentity)}</span>
        )}
        <span className="text-muted-foreground">
          <PositionDate date={profile.referenceDate} />
        </span>
        {coverageStartScope && (
          <span className="text-muted-foreground">
            Início da vigência por mês {coverageStartScope}
          </span>
        )}
      </div>

      {insured.data && <AnalyticsDataTable
        table={{
          title: "Distribuição de profissões",
          scope: [
            states.length
              ? states.map((state) => STATUS_STYLE[state].label).join(", ")
              : "Sem situações selecionadas",
            profile.coverages.find(({ id }) => id === coverage)?.label ?? "Todas as coberturas",
            `Início de vigência · ${bounds?.from ?? "sem início"} a ${bounds?.to ?? "sem fim"}`,
            query ? "Resultado da busca" : "Sem busca",
            `Base de ${summary.total} segurados`,
          ],
          columns: ["Ocupação", "Segurados", "Participação (%)"],
          rows: rows.map(({ label, count, share }) => [label, count, share * 100]),
        }}
      />}
      {insured.isPending || insured.isError ? (
        <p className={captionClass} role="status">{insured.isError ? "Não foi possível carregar as profissões." : "Carregando profissões…"}</p>
      ) : rows.length > 0 ? (
        <>
          <ol className="space-y-2.5" aria-label="Ranking por ocupação">
            {rows.map(({ label, count, share }) => (
              <li
                key={label}
                className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-3 gap-y-1.5"
              >
                <span className="break-words text-xs font-medium">{label}</span>
                <strong className="text-right text-xs font-semibold tabular-nums">
                  {formatInt(count)}
                </strong>
                <span className="min-w-12 text-right text-xs tabular-nums text-muted-foreground">
                  {percent.format(share)}
                </span>
                <div
                  className="col-span-3 h-1.5 overflow-hidden rounded-full bg-muted"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full rounded-full ${label === "Não informado" ? "bg-muted-foreground/70" : "bg-info"}`}
                    style={{ width: `${share * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
          {subtotal < summary.total && (
            <p className={captionClass}>
              {formatInt(subtotal)} de {formatInt(summary.total)} segurados nas categorias exibidas.
            </p>
          )}
        </>
      ) : (
        <EmptyScope noSelection={!states.length}>
          {summary.total === 0
            ? "Nenhum segurado com identidade válida neste recorte."
            : "Nenhuma profissão corresponde à busca."}
        </EmptyScope>
      )}

      <details className="border-t border-border/70 pt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer py-2 font-medium text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          Como os dados são contados
        </summary>
        <p className="mt-1 leading-5">
          O percentual usa os segurados distintos identificados nas apólices elegíveis. A CBO fornece os rótulos conhecidos.
          Ocupações ausentes, sem correspondência inequívoca ou conflitantes entram em Não
          informado.
        </p>
        {summary.unrecognized + summary.conflicting > 0 && (
          <p className="mt-1 leading-5">
            No recorte, {formatInt(summary.unrecognized)} sem correspondência e{" "}
            {formatInt(summary.conflicting)} com ocupações conflitantes.
          </p>
        )}
        {!!insured.data?.policiesWithoutCoverageStartMonth && (
          <p className="mt-1 leading-5">
            {formatInt(insured.data.policiesWithoutCoverageStartMonth)} apólices sem início de vigência registrado
            ficaram fora do recorte por período.
          </p>
        )}
      </details>
    </div>
  );
}

function formatMonth(month: string) {
  return month.split("-").reverse().join("/");
}
