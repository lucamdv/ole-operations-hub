export function countChartLayout(counts: readonly number[]) {
  const max = Math.max(1, ...counts);
  const sparseScale = max <= 5;
  return {
    height: counts.length <= 3 ? 200 : 300,
    maxBarSize: 38,
    ticks: sparseScale ? Array.from({ length: max + 1 }, (_, tick) => tick) : undefined,
    domain: sparseScale ? ([0, max] as const) : undefined,
  };
}
