import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/assert-admin";
import { DEFAULT_KPI_TARGETS } from "@/lib/kpis/derive";
import type { ReceiptForecastCapture } from "@/lib/analytics/receipt-forecast-store.server";

export const captureReceiptForecastInitial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ReceiptForecastCapture> => {
    await assertAdmin(context);
    const { getOperationalContext } = await import("@/lib/environment/context.server");
    const { environment, scope } = getOperationalContext();
    if (environment === "production" || scope !== "homolog") {
      return { status: "unavailable", snapshot: null };
    }
    const [{ loadAnalyticsAggregates }, { captureInitialReceiptForecast }] = await Promise.all([
      import("@/lib/analytics.functions"),
      import("@/lib/analytics/receipt-forecast-store.server"),
    ]);
    const delinquencyDays = DEFAULT_KPI_TARGETS.inadimplenciaDias;
    const { financialEvidence } = await loadAnalyticsAggregates({ delinquencyDays });
    return captureInitialReceiptForecast(financialEvidence, delinquencyDays);
  });
