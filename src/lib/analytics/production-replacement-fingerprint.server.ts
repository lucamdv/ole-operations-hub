import {createHash} from "node:crypto";
import type { ApprovedPredecessor } from "./document-lineage.ts";

/** Identificadores deste mapa ficam apenas em memória. O digest é do conjunto canônico. */
export function replacementFingerprint(links: ReadonlyMap<string, ApprovedPredecessor>): string {
  const rows = Array.from(links, ([successor, value]) => {
    const link = typeof value === "string" ? { predecessorNumber: value } : value;
    return [
      successor,
      link.predecessorNumber.padStart(6, "0"),
      link.cancellationNumber ? link.cancellationNumber.padStart(6, "0") : null,
    ] as const;
  });
  rows.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}
