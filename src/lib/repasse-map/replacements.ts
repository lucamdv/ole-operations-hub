import { isJsonRecord, type JsonRecord } from "../excelsior/motor-sync.core.ts";
import { policyDocumentSequence } from "../policies/status.ts";
import {
  dateOnly,
  repasseBillingDocumentNumber,
  repasseSourceRow,
} from "./core.ts";

const record = (x: unknown): JsonRecord => (isJsonRecord(x) ? x : {});
const normalize = (value: unknown) =>
  String(value ?? "")
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase();
const sequence = (item: JsonRecord) =>
  String(
    item.numero_parcela ??
      item.sequencial_parcela ??
      item.numeroParcela ??
      item.parcela ??
      item.parcela_numero ??
      "",
  )
    .trim()
    .replace(/^0+(?=\d)/, "");

function period(raw: unknown) {
  const root = record(raw);
  const wrapper = record(record(root.endosso_A).proposta_endosso_A);
  const items = record(wrapper.proposta ?? root).itens;
  if (!Array.isArray(items)) return null;
  let result: { start: string; end: string } | null = null;
  for (const item of items) {
    const covers = record(item).coberturas;
    if (!Array.isArray(covers) || !covers.length) return null;
    for (const cover of covers) {
      const dates = record(record(cover).datas);
      const start = dateOnly(dates.inicio_vigencia_cobertura);
      const end = dateOnly(dates.fim_vigencia_cobertura);
      if (
        !start ||
        !end ||
        start >= end ||
        (result && (result.start !== start || result.end !== end))
      )
        return null;
      result = { start, end };
    }
  }
  return result;
}

function settled(row: JsonRecord) {
  const movement = normalize(
    [row.tipo_movimento, row.motivo_movimento, row.situacao_emissao].join(" "),
  );
  return (
    String(row.valor_total ?? "").trim() !== "" &&
    normalize(row.status_pagamento ?? row.situacao_quitacao) === "TOTAL" &&
    (!row.situacao_quitacao || normalize(row.situacao_quitacao) === "TOTAL") &&
    !/ESTORN|RESTITUI|REEMBOL|REVERS|DEVOLU/.test(movement)
  );
}

/** History is evidence only. Never append an earlier payment to the selected period. */
export function reconcileRepasseReplacements(
  current: JsonRecord[],
  history: JsonRecord[],
  emissions: ReadonlyMap<string, unknown>,
) {
  const excluded: string[] = [];
  const review: string[] = [];
  const byDocument = new Map<string, JsonRecord[]>();
  for (const item of [...history, ...current]) {
    const key = repasseBillingDocumentNumber(item);
    if (!key) continue;
    const group = byDocument.get(key) ?? [];
    group.push(item);
    byDocument.set(key, group);
  }

  const items = current.filter((item) => {
    const document = repasseBillingDocumentNumber(item);
    if (!document || !/^\d{30}$/.test(document)) return true;
    const base = document.slice(0, -6);
    const n = Number(document.slice(-6));
    if (n === 0) return true;
    // O cancelamento pode ser numerado antes ou depois do A no mesmo dia.
    const adjacent = [n - 1, n + 1].flatMap((number) => {
      const key = base + String(number).padStart(6, "0");
      const c = record(record(emissions.get(key)).endosso_C);
      const cancel = record(c.proposta_endosso_C);
      if (normalize(cancel.tipo_cancelamento) !== "SUBSTITUICAO") return [];
      const target = policyDocumentSequence(
        String(cancel.numero_endosso_cancelado ?? ""),
        base + "000000",
      );
      // Um C que cancela esta própria emissão não é evidência de crédito recebido.
      if (number > n && Number(target) === n) return [];
      return [{ c, cancel, target, number }];
    });
    if (!adjacent.length) return true;
    const installment = sequence(item);
    const label = `${document} · parcela ${installment || "?"}`;
    const keep = () => {
      review.push(label);
      return true;
    };
    if (adjacent.length !== 1) return keep();
    const { c, cancel, target, number } = adjacent[0]!;
    if (!target || Number(target) >= Math.min(n, number) || !/^[1-9]\d*$/.test(installment))
      return keep();
    const original = base + target;
    const matching = (key: string) =>
      (byDocument.get(key) ?? []).filter(
        (row) => sequence(row) === installment,
      );
    const candidates = matching(original);
    if (candidates.length !== 1 || matching(document).length !== 1)
      return keep();
    const before = candidates[0]!;
    const first = repasseSourceRow(before, null);
    const next = repasseSourceRow(item, null);
    const due = dateOnly(before.data_vencimento);
    if (
      !first ||
      !next ||
      !settled(before) ||
      !settled(item) ||
      !due ||
      due !== dateOnly(item.data_vencimento) ||
      first.paymentDate > next.paymentDate ||
      first.paidValue <= 0 ||
      first.paidValue !== next.paidValue
    )
      return keep();
    const paymentId = (row: JsonRecord) =>
      row.payment_id ??
      row.identificador_pagamento ??
      row.identificador_pago ??
      row.identificador_de_pago;
    if (
      paymentId(before) != null &&
      paymentId(item) != null &&
      paymentId(before) !== paymentId(item)
    )
      return keep();

    const a = record(record(emissions.get(document)).endosso_A);
    const replacement = record(a.proposta_endosso_A);
    const reference =
      replacement.numero_endosso_cancelado ??
      replacement.numero_endosso_substituido;
    if (
      reference != null &&
      policyDocumentSequence(String(reference), base + "000000") !== target
    )
      return keep();
    const reason = normalize(replacement.motivo_endosso);
    const issued = dateOnly(a.data_emissao);
    const previous = period(emissions.get(original));
    const revised = period(emissions.get(document));
    if (
      !issued ||
      first.paymentDate > issued ||
      issued !== dateOnly(c.data_emissao) ||
      issued > next.paymentDate ||
      reason !== normalize(cancel.motivo_endosso) ||
      !previous ||
      !revised ||
      previous.start !== revised.start ||
      !(
        (reason === "AJUSTE" && previous.end === revised.end) ||
        (reason === "RESILICAO" && revised.end <= previous.end)
      )
    )
      return keep();
    excluded.push(
      `${label} · documento de origem ${original} · quitação ${first.paymentDate}`,
    );
    return false;
  });
  return { items, excluded, review };
}
