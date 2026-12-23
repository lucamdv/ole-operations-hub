import { createServerFn } from "@tanstack/react-start";
import { reconcileRepasseReplacements } from "@/lib/repasse-map/replacements";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeBillingAmount, type JsonRecord } from "@/lib/excelsior/motor-sync.core";
import {
  buildRepasseWorkbook,
  filterEligibleBillingItems,
  mergeRepasseBillingItems,
  repasseBillingDocumentNumber,
  repasseSourceRow,
} from "@/lib/repasse-map/core";
import type {
  RepasseGenerationResult,
  RepasseWorkbook,
  RepasseXlsxExport,
} from "@/lib/repasse-map/types";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const periodSchema = z.object({ start: isoDate, end: isoDate }).superRefine((value, context) => {
  if (value.start > value.end) {
    context.addIssue({
      code: "custom",
      path: ["end"],
      message: "A data final deve ser posterior à inicial.",
    });
  }
});

const cellValueSchema = z.union([z.string().max(10_000), z.number().finite(), z.null()]);
const workbookSchema = z.object({
  period: periodSchema,
  generatedAt: z.string().datetime(),
  sourceRows: z.number().int().min(0).max(50_000),
  sheets: z
    .array(
      z.object({
        id: z.enum(["summary", "analytic", "brokerAnalytic", "rules"]),
        name: z.string().min(1).max(31),
        columnWidths: z.array(z.number().positive().max(200)).max(32),
        rows: z
          .array(
            z
              .array(
                z.object({
                  value: cellValueSchema,
                  formula: z.string().max(250).optional(),
                }),
              )
              .max(32),
          )
          .max(50_002),
      }),
    )
    .length(4),
});

const expectedSheets = new Map([
  ["summary", "Capa_Resumo"],
  ["analytic", "Analitico_Dados"],
  ["brokerAnalytic", "Analitico_Dados_Corretores"],
  ["rules", "Regras do Contrato2026"],
]);

const safeTemplateFormulas = new Set(
  [
    "SUM(Analitico_Dados!I3:I1048576,Analitico_Dados_Corretores!I3:I1048576)",
    "C7*D8*-1",
    "$C$7-($C$8*-1)",
    "C9",
    "C12*0.35*-1",
    "($C$9*0.2) * -1",
    "SUM(C13:C14)*-1",
    "SUM(D12:D14)",
    "C15*0.0465*-1",
    "C15+C16",
    "C9*D21*-1",
    "8333.33-(C21*-1)",
    "(C21*-1)+C22",
    "(C9)-(C15)-(C21*-1)+ C29",
    "$C$26*0.1",
    "$C$26*0.9",
    "SUM(Analitico_Dados_Corretores!J3:J1048576)",
    "(C16*-1)+C23+C26",
  ].map((formula) => (formula.startsWith("SUM(D12:D14)") ? formula : `ROUND(${formula},2)`)),
);

function validatedWorkbook(input: RepasseWorkbook) {
  const parsed = workbookSchema.parse(input) as RepasseWorkbook;
  const seen = new Set<string>();
  for (const sheet of parsed.sheets) {
    if (seen.has(sheet.id) || expectedSheets.get(sheet.id) !== sheet.name) {
      throw new Error("Estrutura de abas inválida para o Mapa de Repasses.");
    }
    seen.add(sheet.id);
    for (const row of sheet.rows) {
      for (const item of row) {
        if (
          item.formula &&
          !safeTemplateFormulas.has(item.formula) &&
          !/^IF\(H([1-9]\d*)=0,"",J\1\/H\1\)$/.test(item.formula)
        ) {
          throw new Error("A exportação contém uma fórmula não reconhecida pelo modelo.");
        }
      }
    }
  }
  return parsed;
}

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  mapper: (value: T) => Promise<R>,
) {
  const results = new Array<R>(values.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(values.length, 1)) }, async () => {
      while (cursor < values.length) {
        const index = cursor++;
        results[index] = await mapper(values[index]!);
      }
    }),
  );
  return results;
}

function fortalezaPeriodBounds(start: string, end: string) {
  const utcBoundary = (value: string, nextDay = false) => {
    const [year, month, day] = value.split("-").map(Number);
    // Fortaleza não observa horário de verão: meia-noite local é 03:00 UTC.
    return new Date(Date.UTC(year!, month! - 1, day! + (nextDay ? 1 : 0), 3)).toISOString();
  };
  return { start: utcBoundary(start), endExclusive: utcBoundary(end, true) };
}

export const generateRepasseMap = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { start: string; end: string }) => periodSchema.parse(input))
  .handler(async ({ data }): Promise<RepasseGenerationResult> => {
    const { ExcelsiorMotorClient } = await import("@/lib/excelsior/motor-client.server");
    const client = new ExcelsiorMotorClient();
    const billingResponse = await client.listSettledBilling(data.start, data.end);
    const filtered = filterEligibleBillingItems(billingResponse, data.start, data.end);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bounds = fortalezaPeriodBounds(data.start, data.end);
    const billingFields = "numero_apolice, numero_endosso, numero_parcela, id_parcela_seguradora, numero_proposta, status_pagamento, situacao_emissao, data_quitacao, data_vencimento, valor_total";
    const pageSize = 250;
    async function readPaid(priorPolicies?: string[]) {
      const rows: JsonRecord[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const query = supabaseAdmin.from("policy_billing").select(billingFields)
          .eq("status_pagamento", "Total").order("id").range(offset, offset + pageSize - 1);
        const { data: page, error } = await (priorPolicies
          ? query.in("numero_apolice", priorPolicies).lt("data_quitacao", bounds.start)
          : query.gte("data_quitacao", bounds.start).lt("data_quitacao", bounds.endExclusive));
        if (error) throw error;
        rows.push(...page);
        if (page.length < pageSize) return rows;
      }
    }
    const databaseRows = await readPaid();

    const databaseFiltered = filterEligibleBillingItems(databaseRows ?? [], data.start, data.end);
    const reconciled = mergeRepasseBillingItems(filtered.eligible, databaseFiltered.eligible);
    const fallbackWithoutAmount = reconciled.databaseFallbackItems.filter(
      (item) => normalizeBillingAmount(item.valor_total) === null,
    );
    if (fallbackWithoutAmount.length > 0) {
      throw new Error(
        `${fallbackWithoutAmount.length} parcela(s) recuperada(s) pelo banco ainda estão sem valor_total. Execute a sincronização de cobranças e tente novamente.`,
      );
    }
    const documents = [
      ...new Set(
        reconciled.merged
          .map((item) => repasseBillingDocumentNumber(item))
          .filter((value): value is string => !!value),
      ),
    ];
    const policyNumbers = [
      ...new Set(documents.map((document) => `${document.slice(0, -6)}000000`)),
    ];
    const storedEmissionByDocument = new Map<string, unknown>();
    const history: JsonRecord[] = [];
    for (let i = 0; i < policyNumbers.length; i += 25) {
      const batch = policyNumbers.slice(i, i + 25);
      const withCancellation = new Set<string>();
      for (let offset = 0; ; offset += pageSize) {
        const { data: page, error } = await supabaseAdmin
          .from("endorsements")
          .select("numero_apolice, numero_endosso, proposta")
          .in("numero_apolice", batch)
          .order("id").range(offset, offset + pageSize - 1);
        if (error) throw error;
        for (const endorsement of page) {
          const sequence = String(endorsement.numero_endosso).replace(/\D/g, "").slice(-6).padStart(6, "0");
          const number = endorsement.numero_apolice;
          storedEmissionByDocument.set(number.slice(0, -6) + sequence, endorsement.proposta);
          const raw = endorsement.proposta;
          if (raw && typeof raw === "object" && "endosso_C" in raw) withCancellation.add(number);
        }
        if (page.length < pageSize) break;
      }
      if (withCancellation.size) history.push(...await readPaid([...withCancellation]));
    }
    const reconciliation = reconcileRepasseReplacements(reconciled.merged, history, storedEmissionByDocument);
    const warnings: string[] = [];
    const documentResponses = await mapWithConcurrency(documents, 6, async (document) => {
      try {
        return [document, await client.getIssuanceDocument(document)] as const;
      } catch (error) {
        const storedEmission = storedEmissionByDocument.get(document);
        if (storedEmission) {
          warnings.push(`${document}: data de emissão recuperada do espelho local.`);
          return [document, storedEmission] as const;
        }
        warnings.push(
          `${document}: data de emissão indisponível (${error instanceof Error ? error.message : String(error)}).`,
        );
        return [document, null] as const;
      }
    });
    const emissions = new Map<string, unknown>(documentResponses);
    const rows = reconciliation.items.flatMap((item: JsonRecord) => {
      const document = repasseBillingDocumentNumber(item);
      const mapped = repasseSourceRow(item, document ? emissions.get(document) : null);
      return mapped ? [mapped] : [];
    });

    return {
      workbook: buildRepasseWorkbook(rows, data),
      stats: {
        billingReceived: filtered.received.length,
        settledActiveInPeriod: reconciled.merged.length,
        databaseCandidates: databaseFiltered.eligible.length,
        databaseFallbackAdded: reconciled.databaseFallbackAdded,
        documentsConsulted: documents.length,
        rowsGenerated: rows.length,
        ignoredOutsidePeriod: filtered.ignoredOutsidePeriod,
        ignoredInactiveOrUnsettled: filtered.ignoredInactiveOrUnsettled,
      },
      warnings,
      replacements: { excluded: reconciliation.excluded, review: reconciliation.review },
    };
  });

function safeFilenameDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}.${month}.${year.slice(-2)}`;
}

export const exportRepasseMapXlsx = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { workbook: RepasseWorkbook }) => ({
    workbook: validatedWorkbook(input.workbook),
  }))
  .handler(async ({ data }): Promise<RepasseXlsxExport> => {
    const { createRepasseXlsx } = await import("@/lib/repasse-map/xlsx.server");
    const buffer = await createRepasseXlsx(data.workbook);
    return {
      filename: `Mapa de Repasses - ${safeFilenameDate(data.workbook.period.start)} a ${safeFilenameDate(data.workbook.period.end)}.xlsx`,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      base64: buffer.toString("base64"),
    };
  });
