type AuditPoint = { period: string; value: number | null };

function nextPeriod(period: string) {
  const monthly = period.length === 7;
  const date = new Date((monthly ? period + "-01" : period) + "T00:00:00Z");
  if (monthly) date.setUTCMonth(date.getUTCMonth() + 1);
  else date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString().slice(0, monthly ? 7 : 10);
}

export function buildAuditTrend(points: readonly AuditPoint[]) {
  const observed = points.filter(({ value }) => value !== null);
  const first = observed[0]?.period;
  const last = observed.at(-1)?.period;
  const rows: AuditPoint[] = [];
  for (const point of observed) {
    const previous = rows.at(-1);
    if (previous) {
      const expected = nextPeriod(previous.period);
      // A null mark breaks the line across a gap without changing the exported data.
      if (point.period > expected) rows.push({ period: expected, value: null });
    }
    rows.push(point);
  }
  return { first, last, observed: observed.length, rows };
}
