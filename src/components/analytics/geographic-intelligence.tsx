import { useQueries, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  MapPin,
  Maximize,
  Minimize,
  Search,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnalyticsDataTable } from "./analytics-data-table";
import { territoriallyExhaustive } from "./geographic-coverage";
import { GeographicMap } from "./geographic-map";
import type { PortfolioState } from "@/lib/analytics/contract-scope";
import {
  GEOGRAPHIC_METRICS,
  geographicFillLevel,
  isPublishedGeographicMetric,
  readGeographicMetric,
  type GeographicAnalytics,
  type GeographicMetric,
} from "@/lib/analytics/geography";
import {
  GEOGRAPHIC_BRAZIL_POPULATION,
  GEOGRAPHIC_POPULATION_REFERENCE,
  geographicMunicipalities,
  geographicStates,
  normalizeGeographicName,
  type GeographicTerritory,
} from "@/lib/analytics/geography-catalog";
import {
  municipalContextBounds,
  shapesInBounds,
  type GeographicShape,
} from "@/lib/analytics/geography-viewport";
import "./geographic-intelligence.css";

const MESH_SOURCE = "https://servicodados.ibge.gov.br/api/docs/malhas?versao=4";
const POPULATION_SOURCE =
  "https://ftp.ibge.gov.br/Estimativas_de_Populacao/Estimativas_2026/POP2026_20261029.ods";
const int = new Intl.NumberFormat("pt-BR");
const dollars = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const stateList = Object.values(geographicStates);
const cityList = Object.values(geographicMunicipalities);
const EMPTY_SHAPES: GeographicShape[] = [];
const searchIndex = [...stateList, ...cityList].map((region) => ({
  region,
  name: normalizeGeographicName(region.name),
  abbreviation: geographicStates[region.code.slice(0, 2)]!.abbreviation,
}));

function meshQuery(code: string) {
  return {
    queryKey: ["analytics-geography", "ibge-v4", code] as const,
    staleTime: Infinity,
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<GeographicShape[]> => {
      const result = await fetch(`/analytics-geography/${code}.json`, { signal });
      if (!result.ok) throw new Error("Malha territorial indisponível");
      return result.json();
    },
  };
}

function asDate(value: string) {
  return value.split("-").reverse().join("/");
}

function valueLabel(metric: GeographicMetric, value: number | null, small = false) {
  if (value === null) return "Sem informação";
  const kind = GEOGRAPHIC_METRICS[metric].format;
  if (kind === "usd")
    return `USD ${small ? compact.format(value / 100) : dollars.format(value / 100)}`;
  if (kind === "percent") return percent.format(value);
  return (small ? compact : int).format(value);
}

interface GeographicIntelligenceProps {
  aggregates?: GeographicAnalytics;
  contractStates: readonly PortfolioState[];
  portfolioCount?: number | null;
}

export function GeographicIntelligence({
  aggregates,
  contractStates,
  portfolioCount = null,
}: GeographicIntelligenceProps) {
  const [metric, setMetric] = useState<GeographicMetric>("insured");
  const [display, setDisplay] = useState<"choropleth" | "intensity">("choropleth");
  const [location, setLocation] = useState<{ state: string | null; city: string | null }>({
    state: null,
    city: null,
  });
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedResult, setSelectedResult] = useState(-1);
  const [showAll, setShowAll] = useState(false);
  const [fullscreen, setFullscreen] = useState<"native" | "overlay" | null>(null);
  const mapSection = useRef<HTMLDivElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const locationCrumb = useRef<HTMLSpanElement>(null);
  const focusLocation = useRef(false);
  const searchId = useId();
  const resultsId = useId();
  const metricId = useId();
  const rankingTitleId = useId();
  const nationalMesh = useQuery(meshQuery("BR"));
  const municipalMesh = useQuery({
    ...meshQuery(location.state ?? "BR"),
    enabled: location.state !== null,
  });

  const currentState = location.state !== null ? geographicStates[location.state] : undefined;
  const currentCity = location.city !== null ? geographicMunicipalities[location.city] : undefined;
  const territoryName = currentCity?.name ?? currentState?.name ?? "Brasil";
  const activeMesh = currentState ? municipalMesh : nationalMesh;
  const available = isPublishedGeographicMetric(metric);
  const nationalBounds = nationalMesh.data?.find(([code]) => code === currentState?.code);
  const cityBounds = municipalMesh.data?.find(([code]) => code === currentCity?.code);
  const contextBounds = cityBounds && municipalContextBounds(cityBounds[2]);
  const neighboringStates = contextBounds
    ? shapesInBounds(nationalMesh.data ?? EMPTY_SHAPES, contextBounds)
    : EMPTY_SHAPES;
  const neighboringMeshes = useQueries({
    queries: neighboringStates
      .filter(([code]) => code !== currentState?.code)
      .map(([code]) => meshQuery(code)),
  });
  const mapShapes = contextBounds
    ? shapesInBounds(
        [
          ...(municipalMesh.data ?? EMPTY_SHAPES),
          ...neighboringMeshes.flatMap((mesh) => mesh.data ?? EMPTY_SHAPES),
        ],
        contextBounds,
      )
    : currentState
      ? (municipalMesh.data ?? EMPTY_SHAPES)
      : (nationalMesh.data ?? EMPTY_SHAPES);
  const mapBackground = contextBounds
    ? neighboringStates
    : currentState
      ? (nationalMesh.data ?? EMPTY_SHAPES)
      : EMPTY_SHAPES;
  const nearbyMunicipalities = cityBounds
    ? mapShapes
        .filter(([code]) => code !== currentCity?.code && geographicMunicipalities[code])
        .map(([code, , , [x, y]]) => ({
          ...geographicMunicipalities[code],
          distance: Math.hypot(x - cityBounds[3][0], y - cityBounds[3][1]),
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 4)
    : [];

  const territories = useMemo(() => {
    if (!location.state) return geographicStates;
    if (location.city) return { [location.city]: geographicMunicipalities[location.city] };
    return Object.fromEntries(
      cityList
        .filter(({ code }) => code.startsWith(location.state!))
        .map((city) => [city.code, city]),
    );
  }, [location.city, location.state]);
  const mapTerritories = currentCity ? geographicMunicipalities : territories;

  const values = useMemo(
    () =>
      Object.fromEntries(
        Object.keys(territories).map((code) => [
          code,
          readGeographicMetric(aggregates, code, metric, contractStates),
        ]),
      ),
    [aggregates, contractStates, metric, territories],
  );
  const ranked = Object.values(territories)
    .flatMap((territory) => {
      const value = values[territory.code];
      return value === null || value === undefined ? [] : [{ ...territory, value }];
    })
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "pt-BR"));
  const maximum = ranked[0]?.value ?? 0;
  // At city scale, draw neighboring municipal aggregates from the same published slice.
  const heatValues = currentCity
    ? Object.fromEntries(mapShapes.map(([code]) => [
        code, readGeographicMetric(aggregates, code, metric, contractStates),
      ]))
    : values;
  const heatMaximum = currentCity
    ? Math.max(0, ...Object.values(heatValues).map(value => value ?? 0))
    : maximum;
  const search = normalizeGeographicName(query.replace(/[-,/]+/g, " "));
  const results =
    searchOpen && search
      ? searchIndex
          .filter(
            ({ name, abbreviation, region }) =>
              name.includes(search) ||
              name.concat(" ", abbreviation) === search ||
              abbreviation.concat(" ", name) === search ||
              region.code === search ||
              (region.code.length === 2 && abbreviation === search),
          )
          .sort(
            (a, b) =>
              Number(
                b.name === search ||
                  b.region.code === search ||
                  (b.region.code.length === 2 && b.abbreviation === search),
              ) -
                Number(
                  a.name === search ||
                    a.region.code === search ||
                    (a.region.code.length === 2 && a.abbreviation === search),
                ) ||
              Number(!a.name.startsWith(search)) - Number(!b.name.startsWith(search)) ||
              a.region.code.length - b.region.code.length ||
              a.region.name.localeCompare(b.region.name, "pt-BR"),
          )
          .slice(0, 8)
      : [];
  const population =
    currentCity?.population ?? currentState?.population ?? GEOGRAPHIC_BRAZIL_POPULATION;
  const noScope = !contractStates.length && metric !== "population";
  const scopeCode = currentCity?.code ?? currentState?.code ?? "BR";
  const focusValue = readGeographicMetric(aggregates, scopeCode, metric, contractStates);
  const resultIndex = Math.min(selectedResult, results.length - 1);
  const expanded = Boolean(searchOpen && search && results.length);
  const emptyTerritories = useMemo(() => {
    const empty = new Set<string>();
    if (!aggregates || !contractStates.length || metric === "population") return empty;
    const count = (code: string) => readGeographicMetric(aggregates, code, "policies", contractStates);
    const allStatesCounted = territoriallyExhaustive(
      portfolioCount,
      stateList.map(({ code }) => count(code)),
    );
    if (allStatesCounted) {
      for (const { code } of stateList) if (count(code) === null) empty.add(code);
    }
    if (location.state) {
      const state = location.state;
      const cities = cityList.filter(({ code }) => code.startsWith(state));
      if (territoriallyExhaustive(empty.has(state) ? 0 : count(state), cities.map(({ code }) => count(code)))) {
        for (const { code } of cities) if (count(code) === null) empty.add(code);
      }
    }
    return empty;
  }, [aggregates, contractStates, location.state, metric, portfolioCount]);
  const absenceMessage = contractStates.length !== 1
    ? "Sem apólices nas situações selecionadas nesta localidade"
    : {
        ATIVA: "Sem segurados ativos nesta localidade",
        SUSPENSA: "Sem apólices suspensas nesta localidade",
        CANCELADA: "Sem apólices canceladas nesta localidade",
      }[contractStates[0]!];

  useEffect(() => {
    if (!focusLocation.current) return;
    focusLocation.current = false;
    locationCrumb.current?.focus({ preventScroll: true });
  }, [location]);

  useEffect(() => {
    const sync = () => {
      if (document.fullscreenElement === mapSection.current) setFullscreen("native");
      else setFullscreen((mode) => (mode === "native" ? null : mode));
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    if (fullscreen !== "overlay") return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [fullscreen]);

  async function toggleFullscreen() {
    if (fullscreen === "native") {
      if (document.fullscreenElement === mapSection.current) await document.exitFullscreen();
    } else if (fullscreen === "overlay") {
      setFullscreen(null);
    } else {
      try {
        await mapSection.current?.requestFullscreen();
        if (document.fullscreenElement !== mapSection.current) setFullscreen("overlay");
      } catch {
        setFullscreen("overlay");
      }
    }
    fullscreenButton.current?.focus({ preventScroll: true });
  }

  function navigate(state: string | null, city: string | null = null) {
    focusLocation.current = true;
    setLocation({ state, city });
    setQuery("");
    setSearchOpen(false);
    setSelectedResult(-1);
    setShowAll(false);
  }

  function showRegion(code: string) {
    if (code.length === 2) navigate(code);
    else navigate(code.slice(0, 2), code);
  }

  const focusAbsent = Boolean(scopeCode && emptyTerritories.has(scopeCode));
  const hasUnavailable = Object.entries(values).some(
    ([code, value]) => value === null && !emptyTerritories.has(code),
  );
  let message = "";
  if (!available) message = GEOGRAPHIC_METRICS[metric].description;
  else if (noScope) message = "Selecione ao menos uma situação contratual.";
  else if (metric !== "population" && !aggregates)
    message = "A posição da carteira está indisponível.";
  else if (metric === "delinquencyRate" && !contractStates.includes("ATIVA"))
    message = "A taxa de inadimplência usa apólices ativas. Inclua essa situação para consultar a taxa.";
  else if (!focusAbsent && hasUnavailable && ranked.length === 0)
    message = "O recorte pode ter registros sem informação suficiente ou valores protegidos por privacidade.";

  const labelValue = (value: number | null, code?: string) => {
    if (value !== null) return valueLabel(metric, value);
    if (code && emptyTerritories.has(code)) return absenceMessage;
    if (!aggregates || !available || noScope || metric === "population" ||
      (metric === "delinquencyRate" && !contractStates.includes("ATIVA"))) {
      return "Sem informação";
    }
    return "Sem valor publicável";
  };
  const metricLabel = GEOGRAPHIC_METRICS[metric].label;
  const format = GEOGRAPHIC_METRICS[metric].format;
  const exportRows = currentCity
    ? [
        {
          name: currentCity.name,
          value: focusValue ?? (metric === "population" ? population : null),
        },
      ]
    : ranked.slice(0, showAll ? undefined : 7);
  const publicRows = exportRows.flatMap(({ name, value }) =>
    value === null
      ? []
      : [[name, format === "usd" ? value / 100 : format === "percent" ? value * 100 : value]],
  );
  const hasAbsent = Object.keys(values).some((code) => emptyTerritories.has(code));
  const selectedTerritory = currentCity
    ? `${territoryName}, ${geographicStates[currentCity.code.slice(0, 2)].abbreviation}`
    : territoryName;

  return (
    <div className="geo-intelligence" data-geographic-intelligence>
      <div className="geo-intelligence-toolbar">
        <div>
          <label className="geo-control-label" htmlFor={metricId}>
            Perspectiva
          </label>
          <select
            id={metricId}
            className="geo-control geo-metric-select"
            value={metric}
            onChange={(event) => setMetric(event.target.value as GeographicMetric)}
          >
            {Object.entries(GEOGRAPHIC_METRICS).map(([key, info]) => (
              <option key={key} value={key}>
                {info.label}
                {isPublishedGeographicMetric(key as GeographicMetric) ? "" : " (em validação)"}
              </option>
            ))}
          </select>
        </div>
        <div className="geo-search">
          <label className="geo-control-label" htmlFor={searchId}>
            Território
          </label>
          <div className="geo-control geo-search-field">
            <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <input
              id={searchId}
              type="search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={expanded}
              aria-controls={expanded ? resultsId : undefined}
              aria-activedescendant={
                expanded && resultIndex >= 0 ? `${resultsId}-${resultIndex}` : undefined
              }
              placeholder="Buscar estado ou município"
              autoComplete="off"
              value={query}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setSearchOpen(false)}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelectedResult(-1);
                setSearchOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && results[Math.max(0, resultIndex)]) {
                  event.preventDefault();
                  showRegion(results[Math.max(0, resultIndex)].region.code);
                }
                if (event.key === "Escape" && searchOpen) {
                  event.preventDefault();
                  event.stopPropagation();
                  setSearchOpen(false);
                  setSelectedResult(-1);
                }
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  if (!expanded) {
                    setSearchOpen(true);
                    setSelectedResult(0);
                  } else {
                    const step = event.key === "ArrowDown" ? 1 : -1;
                    const next =
                      resultIndex < 0 && step < 0
                        ? results.length - 1
                        : (resultIndex + step + results.length) % results.length;
                    setSelectedResult(next);
                    document
                      .getElementById(`${resultsId}-${next}`)
                      ?.scrollIntoView({ block: "nearest" });
                  }
                }
              }}
            />
          </div>
          {searchOpen && search && (
            <div className="geo-search-results" aria-label="Resultados da busca">
              {results.length === 0 ? (
                <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
                  Nenhum território encontrado.
                </p>
              ) : (
                <ul id={resultsId} role="listbox" aria-label="Territórios encontrados">
                  {results.map(({ region, abbreviation }, index) => (
                    <li
                      id={`${resultsId}-${index}`}
                      key={region.code}
                      role="option"
                      aria-selected={resultIndex === index}
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={() => showRegion(region.code)}
                    >
                      <span>{region.name}</span>
                      <span className="text-xs text-muted-foreground">{abbreviation}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        ref={mapSection}
        className="geo-intelligence-main"
        data-geo-fullscreen={fullscreen ?? undefined}
        role={fullscreen ? "dialog" : undefined}
        aria-modal={fullscreen ? true : undefined}
        aria-label={fullscreen ? "Inteligência Geográfica em tela cheia" : undefined}
        onKeyDown={(event) => {
          if (fullscreen !== "overlay") return;
          if (event.key === "Escape") {
            event.stopPropagation();
            void toggleFullscreen();
          }
          if (event.key === "Tab") {
            const focusable = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement | SVGElement>(
                "button:not(:disabled), summary, [tabindex='0']",
              ),
            ).filter((element) => element.getClientRects().length > 0);
            const first = focusable[0];
            const last = focusable.at(-1);
            if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            } else if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            }
          }
        }}
      >
        <div
          className="geo-map"
          data-geo-level={currentCity ? "municipality" : currentState ? "state" : "country"}
        >
          <div className="geo-map-header">
            <nav className="geo-breadcrumb" aria-label="Navegação territorial">
              {currentState ? (
                <button type="button" onClick={() => navigate(null)}>
                  Brasil
                </button>
              ) : (
                <span ref={locationCrumb} tabIndex={-1} aria-current="location">
                  Brasil
                </span>
              )}
              {currentState && (
                <>
                  <ChevronRight aria-hidden="true" className="size-3.5" />
                  {currentCity ? (
                    <button type="button" onClick={() => navigate(currentState.code)}>
                      {currentState.name}
                    </button>
                  ) : (
                    <span ref={locationCrumb} tabIndex={-1} aria-current="location">
                      {currentState.name}
                    </span>
                  )}
                </>
              )}
              {currentCity && (
                <>
                  <ChevronRight aria-hidden="true" className="size-3.5" />
                  <span ref={locationCrumb} tabIndex={-1} aria-current="location">
                    {currentCity.name}
                  </span>
                </>
              )}
            </nav>
            <button
              ref={fullscreenButton}
              type="button"
              className="geo-fullscreen-button"
              title={fullscreen ? "Sair da tela cheia" : "Abrir tela cheia"}
              aria-label={fullscreen ? "Sair da tela cheia" : "Abrir tela cheia"}
              onClick={() => void toggleFullscreen()}
            >
              {fullscreen ? (
                <Minimize aria-hidden="true" className="size-4" />
              ) : (
                <Maximize aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-1" role="group" aria-label="Visualização geográfica">
            {([{ value: "choropleth", label: "Coroplético" }, { value: "intensity", label: "Mapa de calor" }] as const).map(mode => (
              <button key={mode.value} type="button" aria-pressed={display === mode.value} onClick={() => setDisplay(mode.value)}
                className="min-h-9 rounded-md px-2.5 text-xs font-medium text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted aria-pressed:text-foreground">
                {mode.label}
              </button>
            ))}
          </div>
          <GeographicMap
            key={currentCity?.code ?? currentState?.code ?? "BR"}
            levelKey={currentCity?.code ?? currentState?.code ?? "BR"}
            shapes={mapShapes}
            backgroundShapes={mapBackground}
            scopeShape={cityBounds ?? nationalBounds}
            cityCode={currentCity?.code ?? null}
            territories={mapTerritories}
            values={heatValues}
            emptyTerritories={emptyTerritories}
            maximum={heatMaximum}
            display={display}
            location={selectedTerritory}
            valueLabel={labelValue}
            onDrill={showRegion}
          />
          {activeMesh.isPending && (
            <p role="status" className="geo-map-message">
              Carregando a malha {currentState ? "municipal" : "nacional"}…
            </p>
          )}
          {activeMesh.isError && (
            <div role="alert" className="geo-map-message">
              <p>Malha territorial indisponível.</p>
              <button type="button" onClick={() => void activeMesh.refetch()}>
                Tentar novamente
              </button>
            </div>
          )}
          <div className="geo-map-legend" aria-label="Legenda do mapa">
            <span>{display === "intensity" ? (currentState ? "Intensidade por município" : "Intensidade por estado") : (currentState ? "Cor por município" : "Cor por estado")}</span>
            {heatMaximum > 0 && (
              <div
                className="geo-scale"
                aria-label={`${metricLabel}, de zero a ${labelValue(heatMaximum)}`}
              >
                <span className="tabular-nums">{valueLabel(metric, 0, true)}</span>
                <div className="geo-scale-swatches" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((level) => (
                    <span
                      key={level}
                      title={`Até ${labelValue((level / 5) ** 2 * heatMaximum)}`}
                      style={display === "intensity"
                        ? { borderRadius: "100%", width: level * 3, height: level * 3, backgroundColor: "var(--geo-fill-4)" }
                        : { backgroundColor: `var(--geo-fill-${level})` }}
                    />
                  ))}
                </div>
                <span className="tabular-nums" title={labelValue(heatMaximum)}>
                  {valueLabel(metric, heatMaximum, true)}
                </span>
              </div>
            )}
            {display === "intensity" && <span>Marcas sobre a malha do IBGE representam totais territoriais.</span>}
            {!currentCity && maximum === 0 && ranked.length > 0 && (
              <span className="geo-zero-key">
                <span aria-hidden="true" />
                {labelValue(0)}
              </span>
            )}
            {currentCity && (
              <>
                <span className="geo-selected-key">
                  <span
                    aria-hidden="true"
                    data-unavailable={(focusValue === null && !focusAbsent) || undefined}
                    data-empty={focusAbsent || undefined}
                  />
                  Município selecionado
                </span>
                <span className="geo-neighbor-key">
                  <span aria-hidden="true" />
                  Limites vizinhos
                </span>
              </>
            )}
            {hasAbsent && (
              <span className="geo-empty-key">
                <span aria-hidden="true" />
                Ausência comprovada
              </span>
            )}
            {hasUnavailable && (
              <span className="geo-unavailable-key">
                <span aria-hidden="true" />
                {labelValue(null)}
              </span>
            )}
          </div>
        </div>

        <aside className="geo-context" aria-label="Informações do território">
          <div className="geo-territory-summary">
            <p className="geo-location-level">
              {currentCity ? "Município" : currentState ? "Unidade federativa" : "País"}
            </p>
            <h3 className="geo-location-title">{territoryName}</h3>
            {currentCity && (
              <p className="geo-municipal-id">
                {currentState?.name} · IBGE {currentCity.code}
              </p>
            )}
            <p className="geo-population">
              <span className="tabular-nums">
                {population === null ? "—" : int.format(population)}
              </span>{" "}
              habitantes
              <span className="geo-population-date">
                IBGE em {asDate(GEOGRAPHIC_POPULATION_REFERENCE)}
              </span>
            </p>
          </div>
          {(scopeCode !== "BR" || metric === "insured") && metric !== "population" && (
            <dl className="geo-territory-indicator">
              <dt>{metricLabel}</dt>
              <dd className="tabular-nums" data-unavailable={focusValue === null || undefined}>
                {labelValue(focusValue, scopeCode)}
              </dd>
            </dl>
          )}
          {message && (
            <p className="geo-panel-message" role="status">
              {message}
            </p>
          )}
          {currentCity ? (
            <div className="geo-city-context">
              <p className="geo-resolution">
                A perspectiva é municipal. A distribuição por áreas do município exige uma fonte
                agregada validada.
              </p>
              {nearbyMunicipalities.length > 0 && (
                <div className="geo-nearby">
                  <p>Municípios próximos</p>
                  <ul>
                    {nearbyMunicipalities.map(({ code, name }) => (
                      <li key={code}>
                        <button type="button" onClick={() => showRegion(code)}>
                          <span>{name}</span>
                          <span>{geographicStates[code.slice(0, 2)].abbreviation}</span>
                          <ChevronRight aria-hidden="true" className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {neighboringMeshes.some((mesh) => mesh.isError) && (
                <p className="geo-panel-message" role="status">
                  Alguns limites de UFs próximas estão indisponíveis.
                </p>
              )}
            </div>
          ) : (
            <details className="geo-ranking group" open>
              <summary id={rankingTitleId}>
                <span>Ranking {currentState ? "municipal" : "estadual"}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 text-muted-foreground group-open:rotate-180"
                />
              </summary>
              {ranked.length > 0 && (
                <ol aria-labelledby={rankingTitleId}>
                  {ranked
                    .slice(0, showAll ? undefined : 7)
                    .map((row: GeographicTerritory & { value: number }) => (
                      <li key={row.code}>
                        <button type="button" onClick={() => showRegion(row.code)}>
                          <span
                            className="geo-rank-swatch"
                            aria-hidden="true"
                            style={{
                              backgroundColor: `var(--geo-fill-${geographicFillLevel(row.value, maximum)})`,
                            }}
                          />
                          <span className="min-w-0 truncate" title={row.name}>
                            {row.name}
                          </span>
                          <span className="tabular-nums">{labelValue(row.value)}</span>
                          <ChevronRight
                            aria-hidden="true"
                            className="size-3.5 text-muted-foreground"
                          />
                        </button>
                      </li>
                    ))}
                </ol>
              )}
              {ranked.length > 7 && (
                <button
                  type="button"
                  className="geo-ranking-more"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll ? "Mostrar os 7 primeiros" : `Mostrar ${ranked.length} territórios`}
                </button>
              )}
              {!message && !focusAbsent && ranked.length === 0 && (
                <p className="geo-panel-message">
                  {hasAbsent ? absenceMessage : "Sem informação"}
                </p>
              )}
            </details>
          )}
        </aside>
      </div>

      {publicRows.length > 0 && (
        <AnalyticsDataTable
          table={{
            title: "Indicadores geográficos",
            scope: [
              selectedTerritory,
              metric === "population" ? "Estimativa do IBGE" : contractStates.join(", "),
              ...(metric !== "population" && aggregates
                ? ["Posição em " + asDate(aggregates.referenceDate)]
                : []),
            ],
            columns: [
              "Território",
              metricLabel + (format === "usd" ? " (USD)" : format === "percent" ? " (%)" : ""),
            ],
            rows: publicRows,
          }}
        />
      )}
      <div className="geo-footer">
        <details className="group">
          <summary className="geo-methodology">
            <ChevronRight aria-hidden="true" className="size-3.5 group-open:rotate-90" />
            Como é calculado
          </summary>
          <div className="geo-method-notes">
            <p>{GEOGRAPHIC_METRICS[metric].description}{metric === "delinquencyRate" && aggregates?.delinquencyDays
              ? ` Régua de ${aggregates.delinquencyDays} dias.` : ""}</p>
            {metric !== "population" && metric !== "insured" && (
              <p>
                Valores da posição atual exigem território reconhecido e uma base suficiente para
                preservar a privacidade.
              </p>
            )}
          </div>
        </details>
        <div className="geo-source">
          {metric !== "population" && aggregates && (
            <span>Posição em {asDate(aggregates.referenceDate)}</span>
          )}
          <a
            href={metric === "population" ? POPULATION_SOURCE : MESH_SOURCE}
            target="_blank"
            rel="noreferrer"
          >
            <MapPin aria-hidden="true" className="size-3.5" />
            IBGE
            <ArrowUpRight aria-hidden="true" className="size-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
