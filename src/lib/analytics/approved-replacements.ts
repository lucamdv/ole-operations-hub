import { z } from "zod";
import type { OperationalContext } from "../environment/scope.ts";
import { documentLineageId, type ApprovedPredecessor } from "./document-lineage.ts";

const approvedReplacementSchema = z
  .array(
    z.object({
      policyNumber: z.string().regex(/^\d{7,40}$/),
      successorNumber: z.string().regex(/^\d{1,6}$/),
      predecessorNumber: z.string().regex(/^\d{1,6}$/),
      cancellationNumber: z.string().regex(/^\d{1,6}$/).optional(),
    }),
  )
  .max(200);

const configKeys = {
  production: "ANALYTICS_APPROVED_REPLACEMENTS_PRODUCTION",
  preview: "ANALYTICS_APPROVED_REPLACEMENTS_PREVIEW",
  development: "ANALYTICS_APPROVED_REPLACEMENTS_DEVELOPMENT",
} as const;

/** Reads only the configuration belonging to the server's verified operational context. */
export function readApprovedPredecessors(
  env: Readonly<Record<string, string | undefined>>,
  context: OperationalContext,
): ReadonlyMap<string, ApprovedPredecessor> {
  if ((context.environment === "production") !== (context.scope === "production")) return new Map();
  const raw = env[configKeys[context.environment]];
  if (!raw) return new Map();
  try {
    const rows = approvedReplacementSchema.safeParse(JSON.parse(raw));
    if (!rows.success) return new Map();
    const approved = new Map<string, ApprovedPredecessor>();
    for (const {
      policyNumber,
      successorNumber,
      predecessorNumber,
      cancellationNumber,
    } of rows.data) {
      const successor = documentLineageId(policyNumber, successorNumber);
      const predecessor = documentLineageId(policyNumber, predecessorNumber);
      if (!successor || !predecessor || predecessor >= successor || approved.has(successor)) {
        return new Map();
      }
      if (cancellationNumber) {
        const cancellation = documentLineageId(policyNumber, cancellationNumber);
        if (!cancellation || cancellation <= predecessor || cancellation === successor) {
          return new Map();
        }
      }
      approved.set(
        successor,
        cancellationNumber ? { predecessorNumber, cancellationNumber } : predecessorNumber,
      );
    }
    return approved;
  } catch {
    return new Map();
  }
}
