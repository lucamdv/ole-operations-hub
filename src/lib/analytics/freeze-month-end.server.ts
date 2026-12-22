import { receiptClosingAccess } from "../../integrations/supabase/client.server.ts";
import { assertProductionReplacementManifest } from "./production-replacement-manifest.server.ts";
import { estimateMonthEnd } from "./month-end.server.ts";

export async function freezePendingMonthEnds(finishedAt: string) {
  const access = receiptClosingAccess();
  if (!access) return;
  const pending = (await access.pending()).filter(cut => Date.parse(cut.captured_at) <= Date.parse(finishedAt));
  if (!pending.length) return;
  const links = assertProductionReplacementManifest(process.env);
  for (const cut of pending) {
    try {
      const value = estimateMonthEnd(cut, links);
      if (value) await access.freeze(value);
      else console.warn("[Analytics] Corte sem previsão comprovável", cut.as_of);
    } catch {
      console.warn("[Analytics] Expectativa mensal pendente", cut.as_of);
    }
  }
}
