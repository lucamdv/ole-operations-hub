import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { deriveOperationalAudit, type OperationalAuditScope } from "./operational-audit";

const PAGE_SIZE = 250;

async function readPages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: T[] | null;
    error: unknown;
  }>,
) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error("Falha ao consultar o histórico de auditorias.");
    if (!data?.length) return rows;
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

export async function loadOperationalAudit(
  userClient: Pick<SupabaseClient<Database>, "from">,
  scope: OperationalAuditScope,
) {
  const [runs, findings, ignores] = await Promise.all([
    readPages((from, to) =>
      supabaseAdmin
        .from("audit_runs")
        .select(
          "id,created_at,data_auditoria,status,status_geral,total_processado,aprovados,reprovados,resumo:raw->resumo,versao:raw->audit_contract_version,status_raw:raw->>status,erro_raw:raw->error,erro_mensagem:raw->>error_message",
        )
        .in("status", ["success", "error"])
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    readPages((from, to) =>
      supabaseAdmin
        .from("audit_findings")
        .select("id,run_id,apolice,tipo_erro,endosso,nivel:detalhes->>nivel")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    readPages((from, to) =>
      userClient.from("audit_ignores").select("apolice,tipo_erro").order("id").range(from, to),
    ),
  ]);
  return deriveOperationalAudit(
    runs.map(({ resumo, versao, status_raw, erro_raw, erro_mensagem, ...run }) => ({
      ...run,
      raw: {
        resumo,
        audit_contract_version: versao,
        status: status_raw,
        error: erro_raw,
        error_message: erro_mensagem,
      },
    })),
    findings.map(({ nivel, ...finding }) => ({
      ...finding,
      nivel: typeof nivel === "string" ? nivel : null,
    })),
    ignores,
    scope,
  );
}
