import { policyStatusClass, policyStatusDescription, type PolicyStatusInfo } from "@/lib/policies/status";
import { cn } from "@/lib/utils";

export function PolicyClassificationBadge({ info, delinquencyDays }: {
  info: PolicyStatusInfo;
  delinquencyDays: number;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        data-contract-state={info.contractState}
        aria-label={`Situação contratual: ${info.contractState}`}
        title={info.contractState === "ATIVA" ? "Apólice ativa" : policyStatusDescription(info, delinquencyDays)}
        className={cn("inline-flex shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
          policyStatusClass(info.contractState === "ATIVA" ? "PAGA" : info.contractState))}
      >
        {info.contractState}
      </span>
      {info.contractState === "ATIVA" && (
        <span aria-label={`Situação financeira: ${info.status}`}
          title={policyStatusDescription(info, delinquencyDays)}
          className={cn("inline-flex shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold", policyStatusClass(info.status))}>
          {info.status}
        </span>
      )}
    </span>
  );
}
