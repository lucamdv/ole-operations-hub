export const EXCELSIOR_API_ORIGIN = "https://api.sistemaexcelsior.com.br";
const RETIRED_API_ORIGIN = "https://servicos-excelsior-prod.azure-api.net";

export function resolveExcelsiorApiOrigin(services: string | undefined, contracts: string | undefined) {
  const value = services?.trim() || contracts?.trim() || EXCELSIOR_API_ORIGIN;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Configure uma origem HTTPS válida para a API Excelsior.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Configure uma origem HTTPS sem caminho, credenciais ou parâmetros para a API Excelsior.");
  }
  if (url.origin !== EXCELSIOR_API_ORIGIN && url.origin !== RETIRED_API_ORIGIN) {
    throw new Error("Use a origem oficial da API Excelsior.");
  }
  return EXCELSIOR_API_ORIGIN;
}
