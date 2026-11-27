import catalog from "./geography-ibge.json" with { type: "json" };

export interface GeographicTerritory {
  code: string;
  name: string;
  population: number | null;
}

export interface GeographicState extends GeographicTerritory {
  abbreviation: string;
}

export const GEOGRAPHIC_POPULATION_REFERENCE = "2026-07-01";
export const GEOGRAPHIC_BRAZIL_POPULATION = catalog.brazil;

export const geographicStates: Record<string, GeographicState> = catalog.states;
export const geographicMunicipalities: Record<string, GeographicTerritory> = catalog.municipalities;

export function normalizeGeographicName(value: unknown): string {
  return typeof value === "string"
    ? value
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toUpperCase()
        .replace(/[^A-Z0-9 ]/g, "")
        .replace(/\s+/g, " ")
        .trim()
    : "";
}
