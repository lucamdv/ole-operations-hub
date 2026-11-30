import type { OperationalContext } from "../environment/scope.ts";

export function resolveHistoryAccess(
  context: Pick<OperationalContext, "schema" | "scope" | "environment">,
  env: Record<string, string | undefined>,
) {
  const capture = env.ANALYTICS_HISTORY_ENABLED === "1";
  if (context.schema === "homolog" && context.scope === "homolog" && context.environment !== "production" &&
    env.VERCEL_ENV !== "production") return { schema: "homolog" as const, capture };
  if (context.schema === "public" && context.scope === "production" && context.environment === "production" &&
    env.VERCEL_ENV === "production" && env.ANALYTICS_HISTORY_PRODUCTION_ENABLED === "1") {
    return { schema: "public" as const, capture };
  }
  return null;
}
