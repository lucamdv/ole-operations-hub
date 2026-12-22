const usd = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "USD",
  currencyDisplay: "code",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const analyticsUsd = (value: number) => usd.format(value);

export const analyticsDate = (value: string) => value.split("-").reverse().join("/");

export function forecastCaptureLabel({ asOf, captureBasis }: { asOf: string; captureBasis?: string }) {
  const date = analyticsDate(asOf);
  switch (captureBasis) {
    case "prior_close": return `Fechamento anterior, ${date}`;
    case "estimated_close": return `Estimativa parcial com base na posição de ${date}`;
    case "opening": return `Abertura do mês, ${date}`;
    case "late": return `Captura tardia, ${date}`;
    default: return `Posição de ${date}`;
  }
}
