import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUDIT_ERROR_GROUPS, KNOWN_AUDIT_ERROR_TYPES } from "@/lib/audit/error-groups";
import { isCivilDate } from "@/lib/analytics/date-filter";

const date = z.string().refine(isCivilDate).nullable();
const scopeSchema = z
  .object({
    from: date,
    to: date,
    granularity: z.enum(["week", "month"]),
    severity: z.enum(["erro", "alerta", "info"]).optional(),
    occurrenceType: z.enum([...KNOWN_AUDIT_ERROR_TYPES, "other"]).optional(),
    category: z
      .enum(Object.keys(AUDIT_ERROR_GROUPS) as (keyof typeof AUDIT_ERROR_GROUPS)[])
      .optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to);

export const getAnalyticsOperationalAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((value: z.infer<typeof scopeSchema>) => scopeSchema.parse(value))
  .handler(async ({ data, context }) => {
    const { loadOperationalAudit } = await import("./analytics/operational-audit.server");
    return loadOperationalAudit(context.supabase, data);
  });
