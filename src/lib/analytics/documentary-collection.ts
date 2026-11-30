import { isCivilDate, withinRange } from "./date-filter.ts";
import type { BillingHealthRow } from "./dashboard-core.ts";
import { fortalezaDateKey } from "../kpis/derive.ts";
import type { PolicyStatus } from "../policies/status.ts";
import { canStillPay } from "./receipt-forecast.ts";

export const COLLECTION_STAGES = {
  upcoming: "A vencer",
  late: "Atrasadas",
  delinquent: "Inadimplentes",
  settled: "Quitadas",
} as const;

export const COLLECTION_AGE_RANGES = ["1–9 dias", "10–29 dias", "30–59 dias", "60 dias ou mais"];

type CollectionStage = keyof typeof COLLECTION_STAGES;
type DocumentaryRow = Pick<
  BillingHealthRow,
  | "numero_apolice"
  | "numero_parcela"
  | "situacao_emissao"
  | "status_pagamento"
  | "data_vencimento"
  | "data_quitacao"
>;

export interface DocumentaryCollection {
  cancelledDocuments: number;
  unclassifiedDocuments: number;
  points: Array<{
    dueDate: string;
    stage: CollectionStage;
    daysOverdue: number;
    count: number;
    nonPayable: number;
  }>;
}

function civilDateTime(date: string | null) {
  return isCivilDate(date) ? Date.parse(`${date}T00:00:00Z`) : null;
}

/** Recebe parcelas já deduplicadas dentro do documento. A posição é atual. */
export function deriveDocumentaryCollection(
  rows: readonly DocumentaryRow[],
  referenceDate: string,
  thresholdDays: number,
  policyStatuses?: ReadonlyMap<string, PolicyStatus>,
): DocumentaryCollection {
  const reference = civilDateTime(referenceDate);
  if (reference === null) throw new Error("Data de referência da cobrança inválida");
  const points = new Map<string, DocumentaryCollection["points"][number]>();
  let cancelledDocuments = 0;
  let unclassifiedDocuments = 0;

  for (const row of rows) {
    const issuance = row.situacao_emissao.trim().toLowerCase();
    if (issuance.startsWith("cancel")) {
      cancelledDocuments += 1;
      continue;
    }
    const dueDate = row.data_vencimento;
    const due = civilDateTime(dueDate);
    const settlement = row.data_quitacao ? fortalezaDateKey(row.data_quitacao) : "";
    const payment = row.status_pagamento.trim().toLowerCase();
    const settled = payment.startsWith("total") && settlement !== "" && settlement <= referenceDate;
    const open = payment.startsWith("abert") && !row.data_quitacao;
    if (
      !issuance.startsWith("ativ") ||
      !/^\d+$/.test(row.numero_parcela.trim()) ||
      dueDate === null ||
      due === null ||
      (!settled && !open)
    ) {
      unclassifiedDocuments += 1;
      continue;
    }

    const daysOverdue = settled ? 0 : Math.max(0, (reference - due) / 86_400_000);
    const stage = settled
      ? "settled"
      : daysOverdue === 0
        ? "upcoming"
        : daysOverdue >= thresholdDays
          ? "delinquent"
          : "late";
    const key = `${dueDate}:${stage}`;
    const nonPayable =
      open && canStillPay(policyStatuses?.get(row.numero_apolice)) === false ? 1 : 0;
    const point = points.get(key);
    if (point) {
      point.count += 1;
      point.nonPayable += nonPayable;
    } else {
      points.set(key, { dueDate, stage, daysOverdue, count: 1, nonPayable });
    }
  }

  return { cancelledDocuments, unclassifiedDocuments, points: Array.from(points.values()) };
}

export function summarizeDocumentaryCollection(
  position: DocumentaryCollection,
  bounds: { from: string | null; to: string | null },
) {
  const stages = { upcoming: 0, late: 0, delinquent: 0, settled: 0 };
  const aging = [0, 0, 0, 0];
  let total = 0;
  let nonPayableOpen = 0;
  let nonPayableOverdue = 0;
  for (const point of position.points) {
    if (!withinRange(point.dueDate, bounds)) continue;
    stages[point.stage] += point.count;
    total += point.count;
    nonPayableOpen += point.nonPayable;
    if (point.daysOverdue > 0) {
      const band =
        point.daysOverdue < 10 ? 0 : point.daysOverdue < 30 ? 1 : point.daysOverdue < 60 ? 2 : 3;
      aging[band]! += point.count;
      nonPayableOverdue += point.nonPayable;
    }
  }
  return { stages, aging, total, nonPayableOpen, nonPayableOverdue };
}
