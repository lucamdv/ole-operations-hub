import type { PortfolioPosition } from "@/lib/analytics/portfolio-history";

export function recordedPortfolioPositions(positions: readonly PortfolioPosition[], reference: string) {
  return positions.filter(({ as_of }) => as_of <= reference).sort((a, b) => a.as_of.localeCompare(b.as_of));
}

export function comparablePortfolioPositions(positions: readonly PortfolioPosition[], reference: string) {
  const recorded = recordedPortfolioPositions(positions, reference);
  const coverage = recorded.at(-1)?.coverage_key;
  if (!coverage) return [];

  let start = recorded.length - 1;
  while (start > 0 && recorded[start - 1]?.coverage_key === coverage) start--;
  return recorded.slice(start);
}
