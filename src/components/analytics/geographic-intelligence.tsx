import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronDown, ChevronRight, MapPin, Search } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { GeographicMap, type GeographicShape } from "./geographic-map";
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
  if (value === null) return "Dado indisponível";
  const kind = GEOGRAPHIC_METRICS[metric].format;
  if (kind === "usd")
    return `USD ${small ? compact.format(value / 100) : dollars.format(value / 100)}`;
  if (kind === "percent") return percent.format(value);
  return (small ? compact : int).format(value);
}

interface GeographicIntelligenceProps {
  aggregates?: GeographicAnalytics;
  contractStates: readonly PortfolioState[];
}

export function GeographicIntelligence({
  aggregates,
  contractStates,
}: GeographicIntelligenceProps) {
  const [metric, setMetric] = useState<GeographicMetric>("capital");
  const [location, setLocation] = useState<{ state: string | null; city: string | null }>({
    state: null,
    city: null,
  });
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const locationTitle = useRef<HTMLHeadingElement>(null);
  const searchId = useId();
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

  const territories = useMemo(() => {
    if (!location.state) return geographicStates;
    return Object.fromEntries(
      cityList
        .filter(({ code }) => code.startsWith(location.state!))
        .map((city) => [city.code, city]),
    );
  }, [location.state]);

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
  const search = normalizeGeographicName(query);
  const results = search
    ? searchIndex
        .filter(
          ({ name, abbreviation, region }) =>
            name.includes(search) ||
            name.concat(" ", abbreviation).includes(search) ||
            (region.code.length === 2 && abbreviation === search),
        )
        .sort(
          (a, b) =>
            Number(!a.name.startsWith(search)) - Number(!b.name.startsWith(search)) ||
            a.region.code.length - b.region.code.length ||
            a.region.name.localeCompare(b.region.name, "pt-BR"),
        )
        .slice(0, 8)
    : [];
  const population =
    currentCity?.population ?? currentState?.population ?? GEOGRAPHIC_BRAZIL_POPULATION;
  const focusValue = currentCity ? (values[currentCity.code] ?? null) : null;
  const noScope = !contractStates.length && metric !== "population";

  function navigate(state: string | null, city: string | null = null) {
    setLocation({ state, city });
    setQuery("");
    setShowAll(false);
    locationTitle.current?.focus();
  }

  function showRegion(code: string) {
    if (code.length === 2) navigate(code);
    else navigate(code.slice(0, 2), code);
  }

  let message = "";
  if (!available) message = GEOGRAPHIC_METRICS[metric].description;
  else if (noScope) message = "Selecione ao menos uma situação contratual.";
  else if (metric !== "population" && !aggregates)
    message = "A posição da carteira está indisponível.";
  else if (ranked.length === 0) message = "Nenhum território com valor publicável neste recorte.";

  const labelValue = (value: number | null) => valueLabel(metric, value);
  const useNationalFallback = Boolean(currentState && !municipalMesh.data);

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
              placeholder="Buscar estado ou município"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && results[0]) {
                  event.preventDefault();
                  showRegion(results[0].region.code);
                }
                if (event.key === "Escape" && query) {
                  event.stopPropagation();
                  setQuery("");
                }
              }}
            />
          </div>
          {search && (
            <div className="geo-search-results" aria-label="Resultados da busca">
              {results.length === 0 ? (
                <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
                  Nenhum território encontrado.
                </p>
              ) : (
                <ul>
                  {results.map(({ region, abbreviation }) => (
                    <li key={region.code}>
                      <button type="button" onClick={() => showRegion(region.code)}>
                        <span>{region.name}</span>
                        <span className="text-xs text-muted-foreground">{abbreviation}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="geo-intelligence-main">
        <div className="geo-map">
          <nav className="geo-breadcrumb" aria-label="Navegação territorial">
            {currentState ? (
              <button type="button" onClick={() => navigate(null)}>
                Brasil
              </button>
            ) : (
              <span aria-current="location">Brasil</span>
            )}
            {currentState && (
              <>
                <ChevronRight aria-hidden="true" className="size-3.5" />
                {currentCity ? (
                  <button type="button" onClick={() => navigate(currentState.code)}>
                    {currentState.name}
                  </button>
                ) : (
                  <span aria-current="location">{currentState.name}</span>
                )}
              </>
            )}
            {currentCity && (
              <>
                <ChevronRight aria-hidden="true" className="size-3.5" />
                <span aria-current="location">{currentCity.name}</span>
              </>
            )}
          </nav>
          <GeographicMap
            levelKey={currentCity?.code ?? currentState?.code ?? "BR"}
            shapes={useNationalFallback ? (nationalMesh.data ?? []) : (activeMesh.data ?? [])}
            scopeShape={cityBounds ?? nationalBounds}
            cityCode={currentCity?.code ?? null}
            territories={useNationalFallback ? {} : territories}
            values={useNationalFallback ? {} : values}
            maximum={maximum}
            location={territoryName}
            viewDescription={
              currentCity
                ? "Limite municipal."
                : "Use as setas para explorar e Enter para selecionar um território."
            }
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
          <div className="geo-map-legend">
            {maximum > 0 && (
              <div className="geo-scale" aria-label={`Escala de zero a ${labelValue(maximum)}`}>
                <span className="tabular-nums">{valueLabel(metric, 0, true)}</span>
                <div className="geo-scale-swatches" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((level) => (
                    <span key={level} style={{ backgroundColor: `var(--geo-fill-${level})` }} />
                  ))}
                </div>
                <span className="tabular-nums">{valueLabel(metric, maximum, true)}</span>
              </div>
            )}
            <span className="geo-unavailable-key">
              <span aria-hidden="true" />
              Dados indisponíveis
            </span>
          </div>
        </div>

        <aside className="geo-context" aria-label="Informações do território">
          <div className="geo-territory-summary">
            <p className="geo-location-level">
              {currentCity ? "Município" : currentState ? "Unidade federativa" : "País"}
            </p>
            <h3 ref={locationTitle} tabIndex={-1} className="geo-location-title">
              {territoryName}
            </h3>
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
          {message && (
            <p className="geo-panel-message" role="status">
              {message}
            </p>
          )}
          {currentCity ? (
            <div className="geo-city-context">
              <p className="text-xs font-medium text-muted-foreground">
                {GEOGRAPHIC_METRICS[metric].label}
              </p>
              <p className="mt-1 text-sm font-semibold tabular-nums">{labelValue(focusValue)}</p>
              <p className="mt-4 text-xs leading-5 text-muted-foreground">
                Mapa de calor indisponível. O detalhamento por área depende de uma fonte agregada
                validada.
              </p>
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
              {!message && ranked.length === 0 && (
                <p className="geo-panel-message">Sem valores no recorte.</p>
              )}
            </details>
          )}
        </aside>
      </div>

      <div className="geo-footer">
        <details className="group">
          <summary className="geo-methodology">
            <ChevronRight aria-hidden="true" className="size-3.5 group-open:rotate-90" />
            Como é calculado
          </summary>
          <div className="geo-method-notes">
            <p>{GEOGRAPHIC_METRICS[metric].description}</p>
            {metric !== "population" && (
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
