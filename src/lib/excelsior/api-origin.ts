export const EXCELSIOR_API_ORIGIN = "https://api.sistemaexcelsior.com.br";
const RETIRED_API_HOST = "servicos-excelsior-prod.azure-api.net";

export function resolveExcelsiorApiOrigin(services: string | undefined, contracts: string | undefined) {
  const value = services?.trim() || contracts?.trim() || EXCELSIOR_API_ORIGIN;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Configure uma origem HTTPS para a API Excelsior em EXCELSIOR_SERVICES_BASE_URL.");
  }
  // Existing deployments may still supply the retired origin via either variable.
  return url.hostname === RETIRED_API_HOST ? EXCELSIOR_API_ORIGIN : url.origin;
}
