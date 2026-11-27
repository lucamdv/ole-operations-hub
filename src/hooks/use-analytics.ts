import { queryOptions, useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { getAnalyticsAggregates, getAnalyticsCollectionPosition } from "@/lib/analytics.functions";
import type { CollectionBounds } from "@/lib/analytics/collection-position";

const authenticated = getRouteApi("/_authenticated");

export const analyticsAggregatesQuery = (delinquencyDays = 10, userId?: string) =>
  queryOptions({
    queryKey: ["analytics", "aggregates", userId, delinquencyDays] as const,
    queryFn: () => getAnalyticsAggregates({ data: { delinquencyDays } }),
    staleTime: 60_000,
    refetchOnMount: "always",
  });

export function useAnalyticsAggregates(delinquencyDays = 10) {
  const { user } = authenticated.useRouteContext();
  return useQuery(analyticsAggregatesQuery(delinquencyDays, user.id));
}

export function useAnalyticsCollectionPosition(
  delinquencyDays: number,
  referenceDate: string,
  { from, to }: CollectionBounds,
) {
  const { user } = authenticated.useRouteContext();
  return useQuery({
    queryKey: ["analytics", "collection", user.id, delinquencyDays, referenceDate, from, to] as const,
    queryFn: () => getAnalyticsCollectionPosition({ data: { delinquencyDays, from, to } }),
    enabled: Boolean(from || to),
    staleTime: 60_000,
  });
}
