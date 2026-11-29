import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/assert-admin";
import { DEFAULT_KPI_TARGETS } from "@/lib/kpis/derive";
import type { PortfolioHistory, PortfolioPosition } from "@/lib/analytics/portfolio-history";
import type { StoredEvent } from "@/lib/analytics/prospective-history.server";

const columns =
  "as_of, active_policies, suspended_policies, cancelled_policies, assessed_policies, delinquent_policies, threshold_days";

export const getAnalyticsPortfolioHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<PortfolioHistory> => {
    const { portfolioPositionTable, prospectiveHistoryAccess } = await import("@/integrations/supabase/client.server");
    const table = portfolioPositionTable();
    if (!table) return { available: false, positions: [] };
    const prospective = prospectiveHistoryAccess()?.read("all");
    const positions = new Map<string, PortfolioPosition>();
    let legacyAvailable = true;
    const size = 250;
    for (let offset = 0; ; offset += size) {
      const { data, error } = await table
        .select(columns)
        .order("as_of")
        .range(offset, offset + size - 1);
      if (error?.code === "42P01" || error?.code === "PGRST205") {
        legacyAvailable = false;
        break;
      }
      if (error) throw new Error("Não foi possível consultar as posições de carteira.");
      for (const row of data) positions.set(row.as_of, row);
      if (data.length < size) break;
    }
    const history = await prospective;
    let coverage: PortfolioHistory["coverage"];
    if (history?.data && !history.error) {
      const { positions: certified, events, gaps } = history.data as unknown as {
        positions: PortfolioPosition[]; events: StoredEvent[]; gaps: unknown[];
      };
      for (const row of certified) positions.set(row.as_of, {
        as_of: row.as_of, coverage_key: row.coverage_key, active_policies: row.active_policies,
        suspended_policies: row.suspended_policies, cancelled_policies: row.cancelled_policies,
        assessed_policies: row.assessed_policies, delinquent_policies: row.delinquent_policies,
        threshold_days: row.threshold_days,
      });
      const { summarizeProspectiveTransitions } = await import("@/lib/analytics/prospective-history.server");
      const { covered, unresolved } = summarizeProspectiveTransitions(events);
      coverage = { gaps: gaps.length, capturedDays: certified.length, transitions: { covered, unresolved } };
    }
    return { available: legacyAvailable || Boolean(coverage), positions: [...positions.values()].sort((a, b) =>
      a.as_of.localeCompare(b.as_of)), coverage };
  });

export const captureAnalyticsPortfolioPosition = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<"created" | "unavailable" | "existing"> => {
    await assertAdmin(context);
    const { portfolioPositionTable } = await import("@/integrations/supabase/client.server");
    const table = portfolioPositionTable();
    if (!table) return "unavailable";
    const { loadAnalyticsAggregates } = await import("@/lib/analytics.functions");
    const { portfolioPosition } = await loadAnalyticsAggregates({
      delinquencyDays: DEFAULT_KPI_TARGETS.inadimplenciaDias,
    });
    if (!portfolioPosition) return "unavailable";
    const { error } = await table.insert(portfolioPosition);
    if (error?.code === "23505") return "existing";
    if (error?.code === "42P01" || error?.code === "PGRST205") return "unavailable";
    if (error) throw new Error("Não foi possível registrar a posição da carteira.");
    return "created";
  });
