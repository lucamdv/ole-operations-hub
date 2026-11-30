import type { PortfolioPosition } from "@/lib/analytics/portfolio-history";

const dayInMilliseconds = 86_400_000;

export function portfolioPlotRows(
  positions: readonly (PortfolioPosition & { rate: number | null })[],
  delinquency: boolean,
) {
  const rows: { timestamp: number; certified: number | null; legacy: number | null }[] = [];
  for (const [index, position] of positions.entries()) {
    const timestamp = Date.parse(position.as_of);
    const previous = positions[index - 1];
    if (position.coverage_key && previous?.coverage_key) {
      const previousTimestamp = Date.parse(previous.as_of);
      if (
        position.coverage_key !== previous.coverage_key ||
        timestamp - previousTimestamp > dayInMilliseconds ||
        (delinquency && position.threshold_days !== previous.threshold_days)
      ) {
        rows.push({ timestamp: (timestamp + previousTimestamp) / 2, certified: null, legacy: null });
      }
    }
    const value = delinquency ? position.rate : position.active_policies;
    rows.push({
      timestamp,
      certified: position.coverage_key ? value : null,
      legacy: position.coverage_key ? null : value,
    });
  }
  return rows;
}
