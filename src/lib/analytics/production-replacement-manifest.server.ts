import manifest from "./production-replacement-manifest.json" with { type: "json" };
import { resolveOperationalScope } from "../environment/scope.ts";
import { readApprovedPredecessors } from "./approved-replacements.ts";
import { replacementFingerprint } from "./production-replacement-fingerprint.server.ts";

export { replacementFingerprint } from "./production-replacement-fingerprint.server.ts";

const production = resolveOperationalScope({ vercelEnvironment: "production", source: "manual" });

/** Validates the set that the financial reader will actually use, without logging it. */
export function assertProductionReplacementManifest(
  env: Readonly<Record<string, string | undefined>>,
  expected = manifest,
) {
  const links = readApprovedPredecessors(env, production);
  if (links.size === 0 || links.size !== expected.count) {
    throw new Error("Configuração dos vínculos financeiros de Production ausente, inválida ou incompleta.");
  }
  if (replacementFingerprint(links) !== expected.fingerprint) {
    throw new Error("Vínculos financeiros de Production divergem do manifesto aprovado.");
  }
  return links;
}
