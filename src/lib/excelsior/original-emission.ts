/** Normalize an authoritative instant without passing the fraction through a JS Date. */
export function originalEmissionInstant(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/i.exec(value.trim());
  if (!match) return null;
  const [, day, time, fraction = "", offset] = match;
  if (day.startsWith("0000")) return null;
  const whole = `${day}T${time}`;
  const local = new Date(whole + "Z");
  const utc = new Date(whole + offset);
  if (
    !Number.isFinite(utc.getTime()) ||
    !Number.isFinite(local.getTime()) ||
    local.toISOString().slice(0, 19) !== whole ||
    !/^\d{4}-/.test(utc.toISOString())
  ) return null;
  return `${utc.toISOString().slice(0, 19)}.${fraction.padEnd(6, "0")}Z`;
}

export function originalEmissionObservations(...sources: unknown[]): string[] {
  return [...new Set(sources.flatMap(source => {
    const timestamp = originalEmissionInstant(source);
    return timestamp ? [timestamp] : [];
  }))].sort();
}

function read(field: string, value: unknown): unknown {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)[field]
    : undefined;
}

/** Only the document's own envelope may supply an endorsement timestamp. */
export function endorsementEmissionEnvelope(value: unknown) {
  const envelopes = ["A", "B", "C", "D"].map(type => read(`endosso_${type}`, value)).filter(envelope =>
    envelope && typeof envelope === "object" && !Array.isArray(envelope));
  return envelopes.length === 1 ? envelopes[0] as Record<string, unknown> : null;
}

export function callbackDocumentEmissionDates(sequence: string, item: Record<string, unknown>, policy?: string): string[] {
  if (!/^[0-9]{6}$/.test(sequence) || sequence === "000000") return [];
  const explicit = Array.isArray(item.data_emissao_documento) ? item.data_emissao_documento.slice(0, 3)
    : [item.data_emissao_documento];
  const envelope = endorsementEmissionEnvelope(item.proposta) ?? endorsementEmissionEnvelope(item);
  const expectedDocument = policy ? policy.slice(0, -6) + sequence : null;
  if (expectedDocument && [item, envelope].some(record =>
    [record?.numero_documento_seguradora, record?.numero_documento].some(number =>
      number != null && String(number).replace(/\D/g, "") !== expectedDocument))) return [];
  return originalEmissionObservations(...explicit, item.data_emissao, envelope?.data_emissao);
}

/** Validate observations from the direct payload or the original in a grouped legacy payload. */
export function callbackOriginalEmissionDates(
  sequence: string,
  item: Record<string, unknown>,
  legacyGroup?: Record<string, unknown>,
): string[] {
  if (sequence !== "000000") return [];
  const explicit = item.data_emissao_original;
  const dates = Array.isArray(explicit) ? explicit.slice(0, 3) : [explicit];
  if (!legacyGroup) return originalEmissionObservations(...dates);
  return originalEmissionObservations(
    ...dates,
    legacyGroup.data_emissao,
    item.data_emissao,
    read("data_emissao", item.proposta),
  );
}
