import { queryOptions, useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { getAnalyticsAggregates, getAnalyticsCollectionPosition, getAnalyticsInsuredProfile } from "@/lib/analytics.functions";
import type { InsuredProfileScope } from "@/lib/analytics/portfolio-profile";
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

export function useAnalyticsInsuredProfile(
  delinquencyDays: number,
  referenceDate: string,
  { states, coverage, from, to }: InsuredProfileScope,
) {
  const { user } = authenticated.useRouteContext();
  return useQuery({
    queryKey: ["analytics", "insured-profile", user.id, delinquencyDays, referenceDate, states, coverage, from, to],
    queryFn: () => getAnalyticsInsuredProfile({ data: { delinquencyDays, states: [...states], coverage, from, to } }),
    staleTime: 60_000,
  });
}
