import { EXCELSIOR_API_ORIGIN } from "./excelsior/api-origin.ts";
import {
  basePolicyNumber, dateOnlyInTimeZone, extractBasePolicies, normalizeBillingResponse, recoverOriginalEmissionObservation,
} from "./excelsior/motor-sync.core.ts";

/** Operational qualification, available only on the protected immutable branch Preview. */
export async function handleExcelsiorQualification(request: Request) {
  const url = new URL(request.url);
  const headers = { "Cache-Control": "private, no-store" };
  if (process.env.VERCEL !== "1" || process.env.VERCEL_ENV !== "preview" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "feat/analytics-v2" || !process.env.VERCEL_GIT_COMMIT_SHA ||
      url.protocol !== "https:" || url.host !== process.env.VERCEL_URL) {
    return new Response(null, { status: 404, headers });
  }

  const section = url.searchParams.get("section");
  if (section !== "issuance" && section !== "billing") return new Response(null, { status: 400, headers });
  const results: Record<string, { status: number | null; recognized: boolean; cloudflare403: boolean }> = {};
  const finish = (status: number) => Response.json({
    sha: process.env.VERCEL_GIT_COMMIT_SHA,
    region: process.env.VERCEL_REGION ?? null,
    origin: EXCELSIOR_API_ORIGIN,
    section,
    results,
  }, { status, headers });

  const username = process.env.EXCELSIOR_API_USERNAME?.trim();
  const password = process.env.EXCELSIOR_API_PASSWORD;
  if (!username || !password) return finish(503);

  async function read(label: string, path: string, timeout: number, token?: string) {
    const result = results[label] = { status: null, recognized: false, cloudflare403: false };
    try {
      const response = await fetch(new URL(path, EXCELSIOR_API_ORIGIN), {
        method: label === "login" ? "POST" : "GET",
        redirect: "error",
        headers: token ? { Accept: "application/json", Authorization: `Bearer ${token}` }
          : { Accept: "application/json", "Content-Type": "application/json" },
        body: label === "login" ? JSON.stringify({ usuario: username, senha: password }) : undefined,
        signal: AbortSignal.timeout(timeout),
      });
      results[label].status = response.status;
      results[label].cloudflare403 = response.status === 403 &&
        (response.headers.has("cf-ray") || response.headers.get("server")?.toLowerCase() === "cloudflare");
      if (response.ok) return await response.json() as unknown;
      await response.body?.cancel();
    } catch {
      // Deliberately retain only status and route labels, including JSON and transport failures.
      result.recognized = false;
    }
    return null;
  }

  const login = await read("login", "/v1/login", 30_000) as { token?: unknown } | null;
  if (typeof login?.token !== "string" || !login.token.trim()) return finish(502);
  const token = login.token;
  results.login.recognized = true;

  if (section === "issuance") {
    const listing = await read("listing", "/backoffice/ro/emissao/?sistema=1009", 30_000, token);
    const sample = extractBasePolicies(listing).find(row => /^\d{24}000000$/.test(basePolicyNumber(row) ?? ""));
    const number = sample && basePolicyNumber(sample);
    if (!sample || !number) return finish(502);
    results.listing.recognized = true;
    const [contract, detail] = await Promise.all([
      read("contract", `/backoffice/ro/contratos/${number}`, 30_000, token),
      read("issuanceDetail", `/backoffice/ro/emissao/${number}`, 30_000, token),
    ]);
    const record = Array.isArray(contract) ? contract[0] : contract;
    results.contract.recognized = !!record && typeof record === "object" &&
      ["ultimo_endosso", "numero_ultimo_endosso", "ultimoEndosso", "numero_apolice"].some(key => key in record);
    results.issuanceDetail.recognized = !!recoverOriginalEmissionObservation(
      Array.isArray(detail) ? detail[0] : detail, number, sample.data_emissao,
    );
  } else {
    const today = new Date();
    const start = dateOnlyInTimeZone(new Date(today.getTime() - 6 * 86_400_000));
    const end = dateOnlyInTimeZone(today);
    const [open, settled] = await Promise.all([
      read("openBilling", "/backoffice/cobranca/parcelas/?tipo=Emissao&quitacao=Aberta&situacao=Ativo&sistemaorigem=1009", 120_000, token),
      read("settledBilling", `/backoffice/cobranca/parcelas/?tipo=Emissao&inicio=${start}&fim=${end}&quitacao=Total&sistemaorigem=1009`, 120_000, token),
    ]);
    const openRows = normalizeBillingResponse(open, { defaultPaymentStatus: "Aberta" });
    const settledRows = normalizeBillingResponse(settled, { defaultPaymentStatus: "Total" });
    results.openBilling.recognized = openRows.length > 0 || Array.isArray(open) && open.length === 0;
    results.settledBilling.recognized = settledRows.length > 0 || Array.isArray(settled) && settled.length === 0;
    const sample = [...openRows, ...settledRows].find(row => /^\d{30}$/.test(row.numero_documento));
    if (!sample) return finish(502);
    const detail = await read("billingDetail", `/backoffice/cobranca/parcelas/${sample.numero_documento}/1`, 120_000, token);
    results.billingDetail.recognized = normalizeBillingResponse(detail, {
      defaultPaymentStatus: "Aberta", fallbackDocument: sample.numero_documento,
    }).length > 0;
  }

  return finish(Object.values(results).every(result => result.status === 200 && result.recognized) ? 200 : 502);
}
