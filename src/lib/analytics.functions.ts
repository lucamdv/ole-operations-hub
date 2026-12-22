import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { deriveBeneficiaryCapital, type BeneficiaryCapitalByState } from "@/lib/analytics/beneficiary-capital";
import {
  deriveBeneficiaryRelationsByState,
  type BeneficiaryRelationsByState,
} from "@/lib/analytics/beneficiary-relations";
import { CONTRACT_STATES, contractStateOf, type PortfolioState } from "@/lib/analytics/contract-scope";
import {
  deriveDocumentaryCollection,
  type DocumentaryCollection,
} from "@/lib/analytics/documentary-collection";
import {
  buildRepasseSeries,
  type MonthlyRepasse,
  type MonthlyRepasseInput,
} from "@/lib/analytics/repasse-rules";
import { derivePaidActivePremiums } from "@/lib/analytics/paid-active";
import { buildFinancialReadModel, type FinancialReadModel } from "@/lib/analytics/financial-read-model";
import { readApprovedPredecessors } from "@/lib/analytics/approved-replacements";
import { assertProductionReplacementManifest } from "@/lib/analytics/production-replacement-manifest.server";
import type { GeographicAnalytics } from "@/lib/analytics/geography";
import type { PortfolioPosition } from "@/lib/analytics/portfolio-history";
import type { PortfolioProfile } from "@/lib/analytics/portfolio-profile-summary";
import type { ReceiptForecastComparison } from "@/lib/analytics/receipt-forecast-store.server";
import type { CollectionBounds } from "@/lib/analytics/collection-position";
import { isCivilDate } from "@/lib/analytics/date-filter";
import {
  classifyAEndorsements,
  deriveFinancialHealth,
  derivePortfolioAnalytics,
  type BillingHealthRow,
  type CorrectionPolicyBucket,
  type CoveragePremiumPoint,
  type FinancialHealth,
  type PolicyAgePoint,
  type PortfolioPolicyInput,
  type PortfolioStatusSummary,
} from "@/lib/analytics/dashboard-core";
import type { BillingRecord } from "@/lib/billing/status";
import { translateProposta } from "@/lib/excelsior/translate";
import { fortalezaDateKey } from "@/lib/kpis/derive";
import type { PolicyStatusInfo } from "@/lib/policies/status";
import { policyDocumentSequence, type PolicyStatus } from "@/lib/policies/status";
import { policyStatusReader } from "@/lib/analytics/policy-status-reader";

export interface IssuanceBucket {
  month: string;
  label: string;
  apolices: number;
  endossoAFatura: number;
  endossoACorrecao: number;
  endossoB?: number;
  endossoC: number;
  endossoD?: number;
  total: number;
}

export type RepasseBucket = MonthlyRepasse;

export interface AnalyticsAggregates {
  issuancesByMonth: IssuanceBucket[];
  observedIssuances?: { months: IssuanceBucket[]; undated: number };
  undatedCorrections?: number;
  correctionsByPolicy: (Pick<CorrectionPolicyBucket, "correctionMonths"> & { state?: PortfolioState; undatedCorrections?: number })[];
  financialHealth: FinancialHealth;
  documentaryCollection: DocumentaryCollection;
  financialEvidence?: FinancialReadModel;
  receiptComparison?: ReceiptForecastComparison[];
  receiptCaptureAvailable?: boolean;
  repasseByMonth: RepasseBucket[];
  portfolioStatus: PortfolioStatusSummary;
  insuredRisk?: { regular: number; late: number; preSuspension: number; policiesWithoutIdentity: number };
  portfolioProfile?: PortfolioProfile;
  portfolioPosition?: PortfolioPosition;
  geography?: GeographicAnalytics;
  policyAges: PolicyAgePoint[];
  beneficiaryRelationsByState: BeneficiaryRelationsByState;
  beneficiaryCapitalByState?: BeneficiaryCapitalByState;
  coveragePremiums: CoveragePremiumPoint[];
  coveragePremiumsByState: Record<PortfolioState, CoveragePremiumPoint[]>;
}

interface PolicyRow {
  id: string;
  numero_apolice: string;
  proposta: unknown;
}

interface EndorsementRow {
  id: string;
  numero_apolice: string;
  numero_endosso: string;
  proposta: unknown;
  created_at: string;
  data_emissao_original: string | null;
  data_emissao_documento: string | null;
}

interface BillingRow extends BillingRecord, BillingHealthRow {
  id: string;
  valor_total: number | string | null;
  updated_at: string | null;
}

const AnalyticsInputSchema = z.object({
  delinquencyDays: z.number().int().min(1).max(365).default(10),
});

const CollectionPositionInputSchema = AnalyticsInputSchema.extend({
  from: z.string().refine(isCivilDate).nullable(),
  to: z.string().refine(isCivilDate).nullable(),
}).refine(({ from, to }) => !from || !to || from <= to);

const InsuredProfileInputSchema = AnalyticsInputSchema.extend({
  states: z.array(z.enum(CONTRACT_STATES)).max(3),
  coverage: z.string().max(140).nullable(),
  from: z.string().refine(isCivilDate).nullable(),
  to: z.string().refine(isCivilDate).nullable(),
}).refine(({ from, to }) => !from || !to || from <= to);

const PAGE_SIZE = 1_000;

async function readAllPages<T>(
  load: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await load(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE_SIZE) return rows;
  }
}

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return month;
  return new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit" })
    .format(new Date(year, monthNumber - 1, 1))
    .replace(".", "");
}

function pickMonth(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const match = iso.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : null;
}

function monthSequence(start: string, end: string) {
  const [startYear, startMonth] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  const cursor = new Date(Date.UTC(startYear!, startMonth! - 1, 1));
  const limit = new Date(Date.UTC(endYear!, endMonth! - 1, 1));
  const months: string[] = [];
  while (cursor <= limit) {
    months.push(`${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}`);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

function currentFortalezaDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function normalizedText(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

export const getAnalyticsAggregates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((value: z.infer<typeof AnalyticsInputSchema>) => AnalyticsInputSchema.parse(value))
  .handler(({ data }) => loadAnalyticsAggregates(data));

export const getAnalyticsCollectionPosition = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((value: z.infer<typeof CollectionPositionInputSchema>) =>
    CollectionPositionInputSchema.parse(value))
  .handler(async ({ data: { delinquencyDays, from, to } }) => {
    const result = await loadAnalyticsAggregates({ delinquencyDays }, { from, to });
    return result.financialEvidence?.collection ?? null;
  });

export const readAnalyticsSources = createServerOnlyFn(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return Promise.all([
      readAllPages<PolicyRow>((from, to) =>
        supabaseAdmin
          .from("policies")
          .select("id, numero_apolice, proposta")
          .order("id", { ascending: true })
          .range(from, to),
      ),
      readAllPages<EndorsementRow>((from, to) =>
        supabaseAdmin
          .from("endorsements")
          .select("id, numero_apolice, numero_endosso, proposta, created_at, data_emissao_original, data_emissao_documento")
          .order("id", { ascending: true })
          .range(from, to),
      ),
      readAllPages<BillingRow>((from, to) =>
        supabaseAdmin
          .from("policy_billing")
          .select(
            "id, numero_apolice, numero_endosso, numero_parcela, id_parcela_seguradora, numero_proposta, status_pagamento, situacao_emissao, data_quitacao, data_vencimento, valor_total, updated_at",
          )
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ]);
});

export const getAnalyticsInsuredProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((value: z.infer<typeof InsuredProfileInputSchema>) => InsuredProfileInputSchema.parse(value))
  .handler(async ({ data }) => {
    const { deriveScopedInsuredProfile } = await import("@/lib/analytics/portfolio-profile");
    const referenceDate = currentFortalezaDate();
    if (!data.states.length) return deriveScopedInsuredProfile([], referenceDate, data);
    const [policies, emissions, billing] = await readAnalyticsSources();
    const { statusOf } = policyStatusReader(emissions, billing, data.delinquencyDays, referenceDate);
    return deriveScopedInsuredProfile(policies.map(policy => {
      const translated = translateProposta(policy.proposta);
      const insured = translated.partes.find(party => normalizedText(party.papel) === "SEGURADO");
      return {
        numeroApolice: policy.numero_apolice,
        state: contractStateOf(statusOf(policy.numero_apolice)),
        birthDate: insured?.dataNascimentoFundacao ?? null,
        coverageStartMonth: pickMonth(translated.datas.inicioVigencia),
        coverages: translated.itens.flatMap(item => item.coberturas.map(({ codigo, nome }) => ({ code: codigo, name: nome }))),
        proposta: policy.proposta,
      };
    }), referenceDate, data);
  });

export const loadAnalyticsAggregates = createServerOnlyFn(
  async (
    data: z.infer<typeof AnalyticsInputSchema>,
    collectionBounds?: CollectionBounds,
  ): Promise<AnalyticsAggregates> => {
    const { getOperationalContext } = await import("@/lib/environment/context.server");
    const operationalContext = getOperationalContext();
    const [policies, emissions, billing] = await readAnalyticsSources();

    const policyNumbers = policies.map((policy) => policy.numero_apolice);
    const startMonthByPolicy = new Map<string, string>();
    for (const policy of policies) {
      const proposal = resolveProposta(recordFrom(policy.proposta));
      const dates = recordFrom(proposal.datas);
      const startMonth = pickMonth(
        typeof dates.inicio_vigencia === "string" ? dates.inicio_vigencia : null,
      );
      if (startMonth) startMonthByPolicy.set(policy.numero_apolice, startMonth);
    }

    const normalizedEmissions = emissions.map((emission) => {
      const raw = recordFrom(emission.proposta);
      const type = resolveEndorsementType(raw);
      return {
        ...emission,
        month: pickMonth(resolveEmissionDate(raw) ?? emission.created_at),
        recordedMonth: recordedOperationalMonth(
          emission.numero_endosso === "000000" && emission.data_emissao_original
            ? emission.data_emissao_original
            : emission.data_emissao_documento ?? (type ? recordFrom(raw[`endosso_${type}`]).data_emissao : resolveProposta(raw).data_emissao),
        ),
        type,
        isPolicy: Number.parseInt(emission.numero_endosso.replace(/\D/g, ""), 10) === 0,
      };
    });

    const classifiedA = classifyAEndorsements(
      policyNumbers,
      startMonthByPolicy,
      normalizedEmissions
        .filter(
          (emission): emission is typeof emission & { month: string } =>
            !emission.isPolicy && emission.type === "A" && emission.month !== null,
        )
        .map((emission) => ({
          id: emission.id,
          numeroApolice: emission.numero_apolice,
          month: emission.month,
          sequence: emission.numero_endosso,
        })),
    );
    const aClassification = new Map(
      classifiedA.classified.map((endorsement) => [endorsement.id, endorsement.classification]),
    );

    const issuanceMap = new Map<string, IssuanceBucket>();
    const policyBaseSeen = new Set<string>();
    const bucket = (month: string) => {
      const current = issuanceMap.get(month) ?? {
        month,
        label: monthLabel(month),
        apolices: 0,
        endossoAFatura: 0,
        endossoACorrecao: 0,
        endossoC: 0,
        total: 0,
      };
      issuanceMap.set(month, current);
      return current;
    };

    for (const emission of normalizedEmissions) {
      if (!emission.month) continue;
      const current = bucket(emission.month);
      if (emission.isPolicy) {
        if (!policyBaseSeen.has(emission.numero_apolice)) {
          current.apolices += 1;
          current.total += 1;
          policyBaseSeen.add(emission.numero_apolice);
        }
        continue;
      }
      if (emission.type === "A") {
        if (aClassification.get(emission.id) === "correction") current.endossoACorrecao += 1;
        else current.endossoAFatura += 1;
        current.total += 1;
      } else if (emission.type === "C") {
        current.endossoC += 1;
        current.total += 1;
      }
    }

    // Bases antigas podem não existir como endosso 000000. Ainda assim a
    // emissão original precisa aparecer no mês de início da operação.
    for (const policy of policies) {
      if (policyBaseSeen.has(policy.numero_apolice)) continue;
      const startMonth = startMonthByPolicy.get(policy.numero_apolice);
      if (!startMonth) continue;
      const current = bucket(startMonth);
      current.apolices += 1;
      current.total += 1;
    }

    const observedMonths = [...issuanceMap.keys(), ...startMonthByPolicy.values()].sort();
    const firstOperationMonth = observedMonths[0] ?? null;
    const lastOperationMonth = observedMonths.at(-1) ?? firstOperationMonth;
    const issuancesByMonth =
      firstOperationMonth && lastOperationMonth
        ? monthSequence(firstOperationMonth, lastOperationMonth).map(
            (month) =>
              issuanceMap.get(month) ?? {
                month,
                label: monthLabel(month),
                apolices: 0,
                endossoAFatura: 0,
                endossoACorrecao: 0,
                endossoC: 0,
                total: 0,
              },
          )
        : [];

    // O Repasse Excelsior permanece com a mesma fonte e regra já validada:
    // valor_total quitado, competência em data_quitacao e composição do mapa.
    const paidActive = derivePaidActivePremiums(billing, emissions);
    const repasseInputByMonth = new Map<string, MonthlyRepasseInput>(
      Array.from(paidActive.byMonth, ([month, value]) => [
        month,
        {
          premioTotalPago: value.usd,
          premioRetidoCorretores: value.corretagemUsd,
        },
      ]),
    );
    const repasseStartMonth =
      [...startMonthByPolicy.values(), ...repasseInputByMonth.keys()].sort()[0] ??
      firstOperationMonth;
    const repasseByMonth = buildRepasseSeries(repasseInputByMonth, repasseStartMonth ?? null);

    const referenceDate = currentFortalezaDate();
    const recordedMonths = new Map<string, IssuanceBucket>();
    const documented = new Set<string>();
    const seenOriginals = new Set<string>();
    const correctionMonthsByPolicy = new Map<string, string[]>();
    const undatedByPolicy = new Map<string, number>();
    let undated = 0;
    let undatedCorrections = 0;
    for (const row of normalizedEmissions) {
      if (!row.isPolicy && !row.type) continue;
      const seq = policyDocumentSequence(row.numero_endosso, row.numero_apolice);
      if (!seq) continue;
      const key = JSON.stringify([row.numero_apolice, seq]);
      if (documented.has(key)) continue;
      documented.add(key);
      if (row.isPolicy) seenOriginals.add(row.numero_apolice);
      const correction = row.type === "A" && aClassification.get(row.id) === "correction";
      if (!row.recordedMonth || row.recordedMonth > referenceDate.slice(0, 7)) {
        undated++;
        if (correction) {
          undatedCorrections++;
          undatedByPolicy.set(row.numero_apolice, (undatedByPolicy.get(row.numero_apolice) ?? 0) + 1);
        }
        continue;
      }
      const month = row.recordedMonth;
      const bucket = recordedMonths.get(month) ?? {
        month, label: monthLabel(month), apolices: 0, endossoAFatura: 0,
        endossoACorrecao: 0, endossoB: 0, endossoC: 0, endossoD: 0, total: 0,
      };
      if (row.isPolicy) bucket.apolices++;
      else if (correction) {
        bucket.endossoACorrecao++;
        const months = correctionMonthsByPolicy.get(row.numero_apolice) ?? [];
        months.push(month);
        correctionMonthsByPolicy.set(row.numero_apolice, months);
      } else if (row.type === "A") bucket.endossoAFatura++;
      else if (row.type === "B") bucket.endossoB = (bucket.endossoB ?? 0) + 1;
      else if (row.type === "C") bucket.endossoC++;
      else if (row.type === "D") bucket.endossoD = (bucket.endossoD ?? 0) + 1;
      bucket.total++;
      recordedMonths.set(month, bucket);
    }
    for (const policy of policies) {
      if (seenOriginals.has(policy.numero_apolice)) continue;
      const month = recordedOperationalMonth(resolveProposta(recordFrom(policy.proposta)).data_emissao);
      if (!month || month > referenceDate.slice(0, 7)) {
        undated++;
        continue;
      }
      const bucket = recordedMonths.get(month) ?? {
        month, label: monthLabel(month), apolices: 0, endossoAFatura: 0,
        endossoACorrecao: 0, endossoB: 0, endossoC: 0, endossoD: 0, total: 0,
      };
      bucket.apolices++;
      bucket.total++;
      recordedMonths.set(month, bucket);
    }
    const { dedupedBilling, billingByPolicy, classificationOf } = policyStatusReader(
      emissions, billing, data.delinquencyDays, referenceDate,
    );

    const policyStatuses = new Map<string, PolicyStatus>();
    const policyClassifications = new Map<string, PolicyStatusInfo>();
    const portfolioInput: PortfolioPolicyInput[] = policies.map((policy) => {
      const translated = translateProposta(policy.proposta);
      const insured = translated.partes.find((party) => normalizedText(party.papel) === "SEGURADO");
      const classification = classificationOf(policy.numero_apolice);
      policyClassifications.set(policy.numero_apolice, classification);
      policyStatuses.set(policy.numero_apolice, classification.status);
      const issuanceMonth =
        pickMonth(
          translated.datas.dataEmissao ??
            translated.datas.assinatura ??
            translated.datas.conclusaoSubscricao ??
            translated.datas.registroOrigem,
        ) ??
        startMonthByPolicy.get(policy.numero_apolice) ??
        null;

      return {
        numeroApolice: policy.numero_apolice,
        state: classification.contractState,
        birthDate: insured?.dataNascimentoFundacao ?? null,
        issuanceMonth,
        coverages: translated.itens.flatMap((item) =>
          item.coberturas.map((coverage) => ({
            code: coverage.codigo,
            name: coverage.nome,
            components: coverage.composicaoPremio
              .filter((line) => normalizedText(line.moeda) === "USD")
              .map((line) => ({
                nature: line.natureza,
                type: line.tipo,
                valueUsd: line.valor,
              })),
          })),
        ),
      };
    });
    const portfolio = derivePortfolioAnalytics(portfolioInput, referenceDate);
    const financialHealth = deriveFinancialHealth(
      portfolioInput
        .filter((policy) => policy.state === "ATIVA")
        .map((policy) => policy.numeroApolice),
      dedupedBilling,
      data.delinquencyDays,
      referenceDate,
      policyStatuses,
    );

    const approvedPredecessors = operationalContext.scope === "production"
      ? assertProductionReplacementManifest(process.env)
      : readApprovedPredecessors(process.env, operationalContext);

    console.info("[analytics] agregados calculados", {
      approvedReplacementCount: approvedPredecessors.size,
      operationalScope: operationalContext.scope,
      referenceDate,
      policies: policies.length,
      emissions: emissions.length,
      billing: billing.length,
      paidBilling: paidActive.eligibleRows,
      matchedPaidBilling: paidActive.matchedRows,
      activePolicies: portfolio.status.activePolicies,
      cancelledPolicies: portfolio.status.cancelledPolicies,
      suspendedPolicies: portfolio.status.suspendedPolicies,
      knownAges: portfolio.policyAges.length,
      coverageBuckets: portfolio.coveragePremiums.length,
    });

    const [{ readInsuredCpf, approvedHistoricalInsured }, { summarizeInsuredRisk }] = await Promise.all([
      import("@/lib/analytics/insured-identity.server"),
      import("@/lib/analytics/insured-metrics.server"),
    ]);
    const insuredByPolicy = new Map<string, string>();
    for (const policy of policies) {
      const cpf = readInsuredCpf(policy.proposta);
      if (cpf) insuredByPolicy.set(policy.numero_apolice, cpf);
    }
    const verifiedInsured = approvedHistoricalInsured(insuredByPolicy, emissions);
    const financialEvidence = buildFinancialReadModel(policies, emissions, dedupedBilling, {
      asOf: referenceDate,
      thresholdDays: financialHealth.thresholdDays,
      policyStatuses,
      approvedPredecessors,
      collectionBounds,
      insuredByPolicy: verifiedInsured,
    });
    const [{ derivePortfolioProfile }, { deriveGeographicAnalytics }, receiptStore] = await Promise.all([
      import("@/lib/analytics/portfolio-profile"),
      import("@/lib/analytics/geography.server"),
      import("@/lib/analytics/receipt-forecast-store.server"),
    ]);
    const captureAvailable = operationalContext.scope === "homolog" &&
      operationalContext.environment !== "production";
    const assessed = [...policyStatuses].filter(([policy, status]) =>
      contractStateOf(status) === "ATIVA" &&
      billingByPolicy.get(policy)?.some((row) => isCivilDate(row.data_vencimento?.slice(0, 10))),
    );
    const portfolioPosition: PortfolioPosition | undefined = captureAvailable ? {
      as_of: referenceDate,
      active_policies: portfolio.status.activePolicies,
      suspended_policies: portfolio.status.suspendedPolicies,
      cancelled_policies: portfolio.status.cancelledPolicies,
      assessed_policies: assessed.length,
      delinquent_policies: assessed.filter(([, status]) => status === "INADIMPLENTE").length,
      threshold_days: financialHealth.thresholdDays,
    } : undefined;
    const initial = await receiptStore.readInitialReceiptForecasts();
    if (operationalContext.scope === "production") {
      const [{ readReceiptMonthEnds }, { estimateMonthEnd }] = await Promise.all([
        import("@/integrations/supabase/client.server"),
        import("@/lib/analytics/month-end.server"),
      ]);
      for (const cut of await readReceiptMonthEnds()) {
        try {
          const estimate = estimateMonthEnd(cut, approvedPredecessors);
          if (estimate) initial.push(estimate);
        } catch {
          console.error("[Analytics] Fechamento mensal inválido", cut.as_of);
        }
      }
    }
    const laterProposalsByPolicy = new Map<string, Record<string, unknown>[]>();
    for (const document of normalizedEmissions) {
      if (document.isPolicy || (document.type !== "A" && document.type !== "B")) continue;
      const proposals = laterProposalsByPolicy.get(document.numero_apolice) ?? [];
      proposals.push(recordFrom(document.proposta));
      laterProposalsByPolicy.set(document.numero_apolice, proposals);
    }
    const beneficiaryPolicies = policies.map((policy) => ({
      state: contractStateOf(policyStatuses.get(policy.numero_apolice)!),
      proposta: recordFrom(policy.proposta),
      laterProposals: laterProposalsByPolicy.get(policy.numero_apolice),
    }));

    return {
      issuancesByMonth,
      observedIssuances: { months: [...recordedMonths.values()].sort((a, b) => a.month.localeCompare(b.month)), undated },
      undatedCorrections,
      correctionsByPolicy: classifiedA.correctionsByPolicy.map(({ numeroApolice }) => {
        const status = policyStatuses.get(numeroApolice);
        return { correctionMonths: correctionMonthsByPolicy.get(numeroApolice) ?? [], state: status ? contractStateOf(status) : undefined, undatedCorrections: undatedByPolicy.get(numeroApolice) };
      }),
      financialHealth,
      documentaryCollection: deriveDocumentaryCollection(
        dedupedBilling,
        referenceDate,
        financialHealth.thresholdDays,
        policyStatuses,
      ),
      financialEvidence,
      receiptComparison: receiptStore.compareReceiptForecastMonths(
        financialEvidence, initial, financialHealth.thresholdDays,
        { requirePriorClose: operationalContext.scope === "production" },
      ),
      receiptCaptureAvailable: captureAvailable,
      repasseByMonth,
      portfolioStatus: portfolio.status,
      insuredRisk: summarizeInsuredRisk(policyStatuses, insuredByPolicy),
      portfolioPosition,
      portfolioProfile: derivePortfolioProfile(portfolioInput.map((policy, index) => ({
        ...policy,
        coverageStartMonth: startMonthByPolicy.get(policy.numeroApolice) ?? null,
        proposta: recordFrom(policies[index]?.proposta),
      })), referenceDate),
      geography: deriveGeographicAnalytics(
        policies.map((policy) => {
          const classification = policyClassifications.get(policy.numero_apolice)!;
          return {
            policyNumber: policy.numero_apolice,
            state: classification.contractState,
            daysOverdue: classification.daysOverdue,
            proposal: recordFrom(policy.proposta),
          };
        }),
        referenceDate,
        verifiedInsured,
        data.delinquencyDays,
      ),
      policyAges: portfolio.policyAges,
      beneficiaryRelationsByState: deriveBeneficiaryRelationsByState(beneficiaryPolicies),
      beneficiaryCapitalByState: deriveBeneficiaryCapital(beneficiaryPolicies),
      coveragePremiums: portfolio.coveragePremiums,
      coveragePremiumsByState: portfolio.coveragePremiumsByState,
    };
  },
);

function recordedOperationalMonth(value: unknown) {
  if (isCivilDate(value)) return value.slice(0, 7);
  if (typeof value !== "string" || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  return fortalezaDateKey(value).slice(0, 7) || null;
}

function recordFrom(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function resolveProposta(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.datas || raw.itens) return raw;
  for (const suffix of ["A", "B", "C", "D"] as const) {
    const wrapper = recordFrom(raw[`endosso_${suffix}`]);
    if (Object.keys(wrapper).length === 0) continue;
    const inner = recordFrom(wrapper[`proposta_endosso_${suffix}`]);
    const inside = recordFrom(inner.proposta);
    if (inside.datas || inside.itens) return inside;
  }
  return raw;
}

function resolveEndorsementType(raw: Record<string, unknown>): "A" | "B" | "C" | "D" | null {
  for (const suffix of ["A", "B", "C", "D"] as const) {
    if (raw[`endosso_${suffix}`]) return suffix;
  }
  return null;
}

function resolveEmissionDate(raw: Record<string, unknown>): string | null {
  for (const suffix of ["A", "B", "C", "D"] as const) {
    const wrapper = recordFrom(raw[`endosso_${suffix}`]);
    if (Object.keys(wrapper).length === 0) continue;
    const inner = recordFrom(wrapper[`proposta_endosso_${suffix}`]);
    const proposal = recordFrom(inner.proposta ?? inner);
    const dates = recordFrom(proposal.datas);
    return (
      (typeof wrapper.data_emissao === "string" && wrapper.data_emissao) ||
      (typeof inner.data_emissao === "string" && inner.data_emissao) ||
      (typeof dates.assinatura === "string" && dates.assinatura) ||
      (typeof dates.conclusao_subscricao === "string" && dates.conclusao_subscricao) ||
      (typeof dates.registro_origem === "string" && dates.registro_origem) ||
      null
    );
  }

  const proposal = resolveProposta(raw);
  const dates = recordFrom(proposal.datas);
  return (
    (typeof raw.data_emissao === "string" && raw.data_emissao) ||
    (typeof dates.assinatura === "string" && dates.assinatura) ||
    (typeof dates.conclusao_subscricao === "string" && dates.conclusao_subscricao) ||
    (typeof dates.registro_origem === "string" && dates.registro_origem) ||
    null
  );
}
