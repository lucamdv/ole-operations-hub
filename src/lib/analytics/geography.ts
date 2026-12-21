import type { PortfolioState } from "./contract-scope.ts";
import { GEOGRAPHIC_BRAZIL_POPULATION, geographicMunicipalities, geographicStates } from "./geography-catalog.ts";

export const GEOGRAPHIC_METRICS = {
  capital: {
    label: "Capital segurado",
    format: "usd",
    description: "Soma parcial dos limites máximos comprovados em USD, um por apólice.",
  },
  policies: {
    label: "Quantidade de apólices",
    format: "count",
    description: "Apólices da posição atual com território reconhecido pelo IBGE.",
  },
  insured: {
    label: "Quantidade de segurados",
    format: "count",
    description: "Segurados distintos com identidade comprovada e território reconhecido. Inclui localidades com apenas um segurado.",
  },
  monthlyPremium: {
    label: "Prêmio mensal",
    format: "usd",
    description: "Aguardando validação da periodicidade e da composição em USD por contrato.",
  },
  delinquentAmount: {
    label: "Valor inadimplente",
    format: "usd",
    description: "Aguardando vínculo territorial com o saldo conciliado por obrigação.",
  },
  delinquencyRate: {
    label: "Taxa de inadimplência",
    format: "percent",
    description:
      "Apólices ativas em pré-suspensão por inadimplência sobre a base ativa classificada.",
  },
  claims: {
    label: "Sinistralidade",
    format: "percent",
    description: "Aguardando dados de sinistros e exposição com denominador validado.",
  },
  population: {
    label: "População residente",
    format: "count",
    description: "Estimativa populacional do IBGE em 1º de julho de 2026.",
  },
} as const;

export type GeographicMetric = keyof typeof GEOGRAPHIC_METRICS;
export type PublishedGeographicMetric = "capital" | "policies" | "delinquencyRate" | "insured";

export interface GeographicAnalytics {
  referenceDate: string;
  delinquencyDays?: number;
  cells: Record<
    string,
    Partial<Record<number, Partial<Record<PublishedGeographicMetric, number>>>>
  >;
}

export function geographicScopeMask(states: readonly PortfolioState[]): number {
  return (
    (states.includes("ATIVA") ? 1 : 0) +
    (states.includes("SUSPENSA") ? 2 : 0) +
    (states.includes("CANCELADA") ? 4 : 0)
  );
}

export function isPublishedGeographicMetric(
  metric: GeographicMetric,
): metric is PublishedGeographicMetric | "population" {
  return (
    metric === "capital" ||
    metric === "policies" ||
    metric === "insured" ||
    metric === "delinquencyRate" ||
    metric === "population"
  );
}

export function readGeographicMetric(
  analytics: GeographicAnalytics | undefined,
  code: string,
  metric: GeographicMetric,
  states: readonly PortfolioState[],
): number | null {
  if (metric === "population") {
    if (code === "BR") return GEOGRAPHIC_BRAZIL_POPULATION;
    return (geographicStates[code] ?? geographicMunicipalities[code])?.population ?? null;
  }
  if (!isPublishedGeographicMetric(metric)) return null;
  return analytics?.cells[code]?.[geographicScopeMask(states)]?.[metric] ?? null;
}

export function geographicFillLevel(value: number | null, max: number): number {
  if (value === null) return 0;
  if (max <= 0) return 1;
  return Math.min(5, Math.max(1, Math.ceil(Math.sqrt(value / max) * 5)));
}

/** Radius ratio so the area of an intensity mark follows the published value. */
export function geographicIntensity(value: number | null, maximum: number): number {
  if (value === null || !Number.isFinite(value) || value <= 0 || !Number.isFinite(maximum) || maximum <= 0) return 0;
  return Math.sqrt(Math.min(1, value / maximum));
}
