import { prospectiveHistoryAccess } from "../../integrations/supabase/client.server.ts";
import { getOperationalContext } from "../environment/context.server.ts";
import { DEFAULT_KPI_TARGETS } from "../kpis/derive.ts";
import { readApprovedPredecessors } from "./approved-replacements.ts";
import { buildProspectiveCapture, type HistoryClaim } from "./prospective-history.server.ts";

export function prospectiveCaptureEnabled() {
  const { schema, scope, environment } = getOperationalContext();
  return schema === "homolog" && scope === "homolog" && environment !== "production" &&
    process.env.ANALYTICS_HISTORY_ENABLED === "1" && process.env.VERCEL_ENV !== "production";
}

export async function processProspectiveHistory() {
  if (!prospectiveCaptureEnabled()) return;
  const secret = process.env.ANALYTICS_HISTORY_HMAC_KEY;
  if (!secret || Buffer.byteLength(secret) < 32) {
    console.warn("[Analytics] Captura isolada sem chave de pseudonimização válida.");
    return;
  }
  const access = prospectiveHistoryAccess();
  if (!access) return;
  const { data, error } = await access.claim();
  if (error) throw new Error("Fila do histórico indisponível.");
  if (data === null) return;
  const claim = data as unknown as HistoryClaim;
  try {
    const { position, events, forecast, nextForecast } = buildProspectiveCapture(
      claim, secret, DEFAULT_KPI_TARGETS.inadimplenciaDias,
      readApprovedPredecessors(process.env, getOperationalContext()),
    );
    const result = await access.finish({
      p_run_id: claim.runId, p_lease: claim.leaseToken, p_position: position, p_events: events,
      p_forecast: forecast, p_next_forecast: nextForecast,
    });
    if (result.error || result.data === "stale") throw new Error("A captura do histórico não foi confirmada.");
  } catch (error) {
    await access.fail(claim.runId, claim.leaseToken).then(() => undefined, () => undefined);
    throw error;
  }
}
