import { withinRange } from "@/lib/analytics/date-filter";
import type { FinancialReadModel } from "@/lib/analytics/financial-read-model";
import { formatInt } from "@/lib/format";
import { analyticsUsd } from "./analytics-format";

const money = (cents: number) => analyticsUsd(cents / 100);
const dayLabel = (date: string) => date.split("-").reverse().join("/");
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));

export function FinancialEvidencePanel({
  data,
  bounds,
}: {
  data: FinancialReadModel;
  bounds: { from: string | null; to: string | null };
}) {
  const months = new Map<string, { month: string; usdCents: number; payments: number }>();
  const visibleDays = data.receipts.days.filter(({ date }) => withinRange(date, bounds));
  let visibleCents = 0;
  for (const day of visibleDays) {
    const month = day.date.slice(0, 7);
    visibleCents += day.usdCents;
    const bucket = months.get(month) ?? { month, usdCents: 0, payments: 0 };
    bucket.usdCents += day.usdCents;
    bucket.payments += day.payments;
    months.set(month, bucket);
  }
  const max = Math.max(1, ...Array.from(months.values(), ({ usdCents }) => usdCents));
  const forecastHasGaps =
    data.forecast.missingSchedulePolicies > 0 ||
    data.forecast.missingRenewalValues > 0 ||
    data.forecast.months.some(({ status }) => status !== "complete");
  let windowLabel = "Toda a série com competência comprovada";
  if (bounds.from && bounds.to)
    windowLabel = `De ${dayLabel(bounds.from)} a ${dayLabel(bounds.to)}`;
  else if (bounds.from) windowLabel = `Desde ${dayLabel(bounds.from)}`;
  else if (bounds.to) windowLabel = `Até ${dayLabel(bounds.to)}`;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="min-w-0">
        <h3 className="text-sm font-semibold">Por vencimento</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Posição de {dayLabel(data.asOf)}. Recuperações elegíveis entram no mês atual.
        </p>
        <table className="mt-3 w-full table-fixed text-xs tabular-nums">
          <thead className="border-b border-border text-left text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 font-medium">
                Mês
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Regular
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Em risco
              </th>
            </tr>
          </thead>
          <tbody>
            {data.forecast.months.map((row) => (
              <tr key={row.month} className="border-b border-border/60">
                <th scope="row" className="py-2 text-left font-medium">
                  {monthLabel(row.month)}
                </th>
                <td className="break-words py-2 pl-1 text-right">
                  {row.status === "unavailable" ? "—" : money(row.regularUsdCents)}
                </td>
                <td className="break-words py-2 pl-1 text-right">
                  {row.status === "unavailable" ? "—" : money(row.atRiskUsdCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {forecastHasGaps && (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Cobertura parcial. {formatInt(data.forecast.missingSchedulePolicies)} sem período de
            renovação confirmado e {formatInt(data.forecast.missingRenewalValues)} com renovação sem
            data ou valor estimável.
          </p>
        )}
        {data.forecast.months.some(({ estimatedUsdCents }) => estimatedUsdCents > 0) && (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Renovações estimadas incluídas nessa janela ·{" "}
            {money(data.forecast.months.reduce((sum, row) => sum + row.estimatedUsdCents, 0))}
          </p>
        )}
        {data.forecast.agenda.length > 0 && (
          <details className="mt-3 rounded-md border border-border px-3 text-xs">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium focus-visible:outline-ring">
              Agenda esperada de cobertura
            </summary>
            <ul className="space-y-2 pb-3 text-muted-foreground">
              {data.forecast.agenda.map((row) => (
                <li key={row.month}>
                  <span className="font-medium text-foreground">{monthLabel(row.month)}</span>
                  {" · "}
                  {formatInt(row.expectedPeriods)} períodos, {formatInt(row.estimatedEmissions)}{" "}
                  emissões estimadas e {formatInt(row.estimatedDueDates)} vencimentos estimados.
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <section className="min-w-0 lg:border-l lg:border-border lg:pl-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">Recebimentos confirmados</h3>
          {months.size > 0 && (
            <p className="text-sm font-semibold tabular-nums">{money(visibleCents)}</p>
          )}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{windowLabel}</p>
        {months.size === 0 ? (
          <p className="mt-4 text-xs text-muted-foreground">
            Sem recebimentos confirmados no período.
          </p>
        ) : (
          <ul className="mt-3 space-y-3" aria-label="Recebimentos comprovados por mês">
            {[...months.values()].map(({ month, usdCents, payments }) => (
              <li key={month} className="text-xs tabular-nums">
                <div className="mb-1 flex flex-wrap justify-between gap-x-2">
                  <span>
                    {monthLabel(month)}{" "}
                    <span className="text-muted-foreground">
                      · {formatInt(payments)} {payments === 1 ? "pagamento" : "pagamentos"}
                    </span>
                  </span>
                  <span className="font-semibold">{money(usdCents)}</span>
                </div>
                <div aria-hidden="true" className="h-2 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary/75"
                    style={{ width: `${(usdCents * 100) / max}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        {!bounds.from && !bounds.to && data.receipts.paidPolicies > 0 && (
          <p className="text-xs leading-5 text-muted-foreground">
            Prêmio bruto confirmado em {formatInt(data.receipts.paidPolicies)} apólices ·{" "}
            {money(data.receipts.accumulatedUsdCents)} no histórico consultado
            {data.receipts.unallocated > 0 ? " · Inclui pagamentos sem competência comprovada" : ""}
            {data.receipts.paymentIssues > 0 ? " · Conciliação parcial" : ""}.
          </p>
        )}
        {data.receipts.status !== "complete" && (
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Série {data.receipts.status === "partial" ? "parcial" : "indisponível"}.{" "}
            {formatInt(data.receipts.paymentIssues)} pendências de conciliação e{" "}
            {formatInt(data.receipts.unallocated)} sem competência original comprovada na base.
          </p>
        )}
      </section>
      <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground lg:col-span-2">
        {formatInt(data.source.billingRows)} registros de cobrança,{" "}
        {formatInt(data.source.verifiedLinks)} substituições conciliadas e{" "}
        {formatInt(data.source.unresolvedBillingRows)} registros em revisão.
      </p>
    </div>
  );
}
