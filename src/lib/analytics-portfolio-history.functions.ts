import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/assert-admin";
import { DEFAULT_KPI_TARGETS } from "@/lib/kpis/derive";
import type { PortfolioPosition } from "@/lib/analytics/portfolio-history";

const columns =
  "as_of, active_policies, suspended_policies, cancelled_policies, assessed_policies, delinquent_policies, threshold_days";

export const getAnalyticsPortfolioHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{ available: boolean; positions: PortfolioPosition[] }> => {
    const { portfolioPositionTable } = await import("@/integrations/supabase/client.server");
    const table = portfolioPositionTable();
    if (!table) return { available: false, positions: [] };
    const positions: PortfolioPosition[] = [];
    const size = 250;
    for (let offset = 0; ; offset += size) {
      const { data, error } = await table
        .select(columns)
        .order("as_of")
        .range(offset, offset + size - 1);
      if (error?.code === "42P01" || error?.code === "PGRST205") {
        return { available: false, positions: [] };
      }
      if (error) throw new Error("Não foi possível consultar as posições de carteira.");
      positions.push(...data);
      if (data.length < size) return { available: true, positions };
    }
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
