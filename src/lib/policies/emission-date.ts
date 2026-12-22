interface EmissionRow {
  numero_endosso: string;
  data_emissao_original: string | null;
  data_emissao_documento: string | null;
}

export function originalEmission(rows: readonly EmissionRow[]) {
  return rows.find((row) => /^0{1,6}$/.test(row.numero_endosso))?.data_emissao_original ?? null;
}

export function documentEmission(row: EmissionRow) {
  return /^0{1,6}$/.test(row.numero_endosso) ? row.data_emissao_original : row.data_emissao_documento;
}

export function formatEmission(iso: string | null) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "—";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: dateOnly ? undefined : "short",
    timeZone: dateOnly ? "UTC" : "America/Recife",
  }).format(date);
}
