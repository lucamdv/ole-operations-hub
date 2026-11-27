import { queryOptions, useQuery } from "@tanstack/react-query";
import { getAnalyticsAggregates, getAnalyticsCollectionPosition } from "@/lib/analytics.functions";
import type { CollectionBounds } from "@/lib/analytics/collection-position";

export const analyticsAggregatesQuery = (delinquencyDays = 10) =>
  queryOptions({
    queryKey: ["analytics", "aggregates", delinquencyDays] as const,
    queryFn: () => getAnalyticsAggregates({ data: { delinquencyDays } }),
    staleTime: 60_000,
  });

export function useAnalyticsAggregates(delinquencyDays = 10) {
  return useQuery(analyticsAggregatesQuery(delinquencyDays));
}

export function useAnalyticsCollectionPosition(
  delinquencyDays: number,
  referenceDate: string,
  { from, to }: CollectionBounds,
) {
  return useQuery({
    queryKey: ["analytics", "collection", delinquencyDays, referenceDate, from, to] as const,
    queryFn: () => getAnalyticsCollectionPosition({ data: { delinquencyDays, from, to } }),
    enabled: Boolean(from || to),
    staleTime: 60_000,
  });
}
