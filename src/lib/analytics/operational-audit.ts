import { auditResultSummary, type AuditResultLike } from "../audit/result-summary.ts";
import {
  AUDIT_ERROR_GROUP_ORDER,
  classifyAuditError,
  KNOWN_AUDIT_ERROR_TYPES,
  type AuditErrorGroupCode,
} from "../audit/error-groups.ts";
import { buildIgnoreSets, isIgnoredFinding, type IgnoreEntry } from "../audit/ignore-filter.ts";
import { fortalezaDateKey, type FindingLite } from "../kpis/derive.ts";
import { isCivilDate, withinRange } from "./date-filter.ts";

export interface OperationalAuditBounds {
  from: string | null;
  to: string | null;
}

export interface OperationalAuditScope extends OperationalAuditBounds {
  granularity: "week" | "month";
  severity?: "erro" | "alerta" | "info";
  occurrenceType?: string;
  category?: AuditErrorGroupCode;
}

export interface OperationalAuditRun extends AuditResultLike {
  id: string;
  created_at: string;
  data_auditoria: string | null;
}

const normalizeType = (value: string) =>
  value.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
const knownTypes = new Map(KNOWN_AUDIT_ERROR_TYPES.map((type) => [normalizeType(type), type]));

function auditDay(run: OperationalAuditRun) {
  const date = run.data_auditoria ?? run.created_at;
  return isCivilDate(date) ? date : fortalezaDateKey(date);
}

function periodKey(day: string, granularity: OperationalAuditScope["granularity"]) {
  if (granularity === "month") return day.slice(0, 7);
  const date = new Date(day + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function severity(level: string | null) {
  const label = level?.trim().toUpperCase();
  if (label === "ERRO") return "erro";
  if (label === "ALERTA" || label === "WARN" || label === "ATENÇÃO") return "alerta";
  return "info";
}

function evidence(finding: FindingLite) {
  const type = normalizeType(finding.tipo_erro);
  const policy = finding.apolice.trim();
  return {
    type,
    policy,
    key: JSON.stringify([policy, type, (finding.endosso ?? "").trim()]),
    publicType: knownTypes.get(type) ?? "other",
    category: classifyAuditError(finding.tipo_erro).codigo,
    severity: severity(finding.nivel),
    finding,
  };
}

type Evidence = ReturnType<typeof evidence>;
const emptyRate = () => ({
  audited: 0,
  inconsistent: 0,
  occurrences: 0,
  validRuns: 0,
  partialRuns: 0,
  skippedRuns: 0,
  unmatchedFindingsRuns: 0,
});

function finishRate(rate: ReturnType<typeof emptyRate>) {
  const { audited, inconsistent, occurrences, unmatchedFindingsRuns } = rate;
  return {
    ...rate,
    occurrences: unmatchedFindingsRuns ? null : occurrences,
    ratePercent: audited ? (inconsistent / audited) * 100 : null,
    findingsPerAudit: audited && !unmatchedFindingsRuns ? occurrences / audited : null,
  };
}

type RateBucket = ReturnType<typeof emptyRate>;
const nonnegativeInteger = (count: unknown): count is number =>
  typeof count === "number" && Number.isSafeInteger(count) && count >= 0;

function hasTechnicalError(run: OperationalAuditRun) {
  const raw = run.raw;
  return (
    auditResultSummary(run).technicalError ||
    Boolean(
      raw &&
      typeof raw === "object" &&
      (("error" in raw && raw.error) || ("error_message" in raw && raw.error_message)),
    )
  );
}

function forRate(
  run: OperationalAuditRun,
  findingRows: Evidence[],
  matches: (row: Evidence) => boolean,
  filtered: boolean,
) {
  const contribution = emptyRate();
  const coverage = auditResultSummary(run);
  const { total_processado: audited, aprovados: approved, reprovados: rejected } = run;
  if (
    run.status !== "success" ||
    hasTechnicalError(run) ||
    !["SUCESSO", "ALERTA", "PARCIAL"].includes(run.status_geral?.toUpperCase() ?? "") ||
    !nonnegativeInteger(audited) ||
    !nonnegativeInteger(approved) ||
    !nonnegativeInteger(rejected) ||
    approved + rejected !== audited
  ) {
    contribution.skippedRuns = 1;
    return contribution;
  }

  const coveredPolicies = new Set(findingRows.map((row) => row.policy));
  const detailed = coveredPolicies.size === rejected;
  if (filtered && !detailed) {
    contribution.skippedRuns = 1;
    return contribution;
  }

  const matched = findingRows.filter(matches);
  contribution.audited = audited;
  contribution.inconsistent = filtered ? new Set(matched.map((row) => row.policy)).size : rejected;
  contribution.occurrences = detailed ? new Set(matched.map((row) => row.key)).size : 0;
  contribution.validRuns = 1;
  contribution.partialRuns = Number(coverage.partial);
  contribution.unmatchedFindingsRuns = Number(!detailed);
  return contribution;
}

function addRate(rate: RateBucket, row: RateBucket) {
  for (const key of Object.keys(rate) as Array<keyof RateBucket>) rate[key] += row[key];
}

const emptyRecurrence = () => ({
  runs: 0,
  partialRuns: 0,
  occurrences: new Set<string>(),
  categories: new Map<AuditErrorGroupCode, Set<string>>(),
  types: new Map<string, Set<string>>(),
});

function addRecurrence(bucket: ReturnType<typeof emptyRecurrence>, row: Evidence) {
  bucket.occurrences.add(row.key);
  const category = bucket.categories.get(row.category) ?? new Set<string>();
  category.add(row.key);
  bucket.categories.set(row.category, category);
  const type = bucket.types.get(row.publicType) ?? new Set<string>();
  type.add(row.key);
  bucket.types.set(row.publicType, type);
}

/** Combines stored audit evidence and emits aggregates only. */
export function deriveOperationalAudit(
  runs: readonly OperationalAuditRun[],
  findings: readonly FindingLite[],
  ignores: IgnoreEntry[],
  scope: OperationalAuditScope,
) {
  const ignoreSets = buildIgnoreSets(ignores);
  const knownSince = new Map<string, string>();
  const byRun = new Map<string, Evidence[]>();
  const runEntries = runs
    .map((run) => ({ run, day: auditDay(run) }))
    .filter(({ day }) => day && (!scope.to || day <= scope.to))
    .sort((left, right) => left.day.localeCompare(right.day));
  const successfulDays = new Map(
    runEntries
      .filter(({ run }) => run.status === "success" && !hasTechnicalError(run))
      .map(({ run, day }) => [run.id, day]),
  );
  for (const finding of findings) {
    const day = successfulDays.get(finding.run_id);
    if (!day) continue;
    const row = evidence(finding);
    if (!row.policy || !row.type) continue;
    const rows = byRun.get(finding.run_id) ?? [];
    rows.push(row);
    byRun.set(finding.run_id, rows);
    if (isIgnoredFinding(ignoreSets, finding)) continue;
    const previous = knownSince.get(row.type);
    if (!previous || day < previous) knownSince.set(row.type, day);
  }

  const rate = emptyRate();
  const ratePeriods = new Map<string, RateBucket>();
  const recurrence = emptyRecurrence();
  const recurrencePeriods = new Map<string, ReturnType<typeof emptyRecurrence>>();
  const selectedFrom = scope.from ?? runEntries[0]?.day ?? "";
  const filtered = Boolean(scope.severity || scope.occurrenceType || scope.category);
  const matches = (row: Evidence) =>
    (!scope.severity || scope.severity === row.severity) &&
    (!scope.occurrenceType || scope.occurrenceType === row.publicType) &&
    (!scope.category || scope.category === row.category);

  for (const { run, day } of runEntries) {
    if (!withinRange(day, scope)) continue;
    if (run.status !== "success" && run.status !== "error") continue;
    const period = periodKey(day, scope.granularity);
    const rateBucket = ratePeriods.get(period) ?? emptyRate();
    const rows = byRun.get(run.id) ?? [];
    const rateContribution = forRate(run, rows, matches, filtered);
    addRate(rateBucket, rateContribution);
    addRate(rate, rateContribution);
    ratePeriods.set(period, rateBucket);

    if (!successfulDays.has(run.id)) continue;
    const recurrenceBucket = recurrencePeriods.get(period) ?? emptyRecurrence();
    const periodFrom = scope.granularity === "month" ? period + "-01" : period;
    const bucketFrom = periodFrom > selectedFrom ? periodFrom : selectedFrom;
    recurrence.runs++;
    recurrenceBucket.runs++;
    const partial =
      auditResultSummary(run).partial ||
      rateContribution.skippedRuns > 0 ||
      rateContribution.unmatchedFindingsRuns > 0;
    recurrence.partialRuns += Number(partial);
    recurrenceBucket.partialRuns += Number(partial);
    for (const row of rows) {
      const first = knownSince.get(row.type);
      if (!first || !matches(row) || isIgnoredFinding(ignoreSets, row.finding)) continue;
      if (first < selectedFrom) addRecurrence(recurrence, row);
      if (first < bucketFrom) addRecurrence(recurrenceBucket, row);
    }
    recurrencePeriods.set(period, recurrenceBucket);
  }

  return {
    rate: {
      total: finishRate(rate),
      periods: Array.from(ratePeriods, ([period, row]) => ({ period, ...finishRate(row) })),
    },
    recurrence: {
      total: recurrence.occurrences.size,
      runs: recurrence.runs,
      partialRuns: recurrence.partialRuns,
      categories: AUDIT_ERROR_GROUP_ORDER.map((category) => ({
        category,
        total: recurrence.categories.get(category)?.size ?? 0,
      })),
      types: [...KNOWN_AUDIT_ERROR_TYPES, "other"].map((type) => ({
        type,
        total: recurrence.types.get(type)?.size ?? 0,
      })),
      periods: Array.from(recurrencePeriods, ([period, row]) => ({
        period,
        total: row.occurrences.size,
        runs: row.runs,
        partialRuns: row.partialRuns,
      })),
    },
  };
}

export type OperationalAuditReport = ReturnType<typeof deriveOperationalAudit>;
