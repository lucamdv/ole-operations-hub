import assert from "node:assert/strict";
import test from "node:test";

test("geographic intensity uses only positive published values and scales the symbol by area", async () => {
  const { geographicIntensity } = await import("../src/lib/analytics/geography.ts");
  assert.equal(geographicIntensity(null, 100), 0);
  assert.equal(geographicIntensity(0, 100), 0);
  assert.equal(geographicIntensity(25, 0), 0);
  assert.equal(geographicIntensity(25, 100), 0.5);
  assert.equal(geographicIntensity(100, 100), 1);
});

test("LTV exposes reconciliation bands and chronological accumulation without allocating undated payments", async () => {
  const { summarizeInsuredPayments } = await import("../src/lib/analytics/insured-metrics.server.ts");
  const result = summarizeInsuredPayments({
    obligations: [
      { policyId: "x", payment: { date: "2026-01-05", usdCents: 30_000 } },
      { policyId: "x", payment: { date: null, usdCents: 10_000 } },
      { policyId: "y", payment: { date: "2026-03-20", usdCents: 60_000 } },
      { policyId: "y", payment: { date: "2026-08-01", usdCents: 60_000 } },
    ],
    issues: [],
  }, new Map([["x", "identity-alpha"], ["y", "identity-beta"]]), "2026-06-01");
  assert.equal(result.ltv.status, "partial");
  assert.deepEqual(result.ltv.bands.map(band => [band.insuredCount, band.usdCents]), [
    [0, 0], [1, 40_000], [1, 60_000], [0, 0], [0, 0],
  ]);
  assert.deepEqual(result.ltv.monthly.map(month => [month.month, month.usdCents, month.accumulatedUsdCents]), [
    ["2026-01", 30_000, 30_000], ["2026-03", 60_000, 90_000],
  ]);
  assert.doesNotMatch(JSON.stringify(result), /identity-alpha|identity-beta/);
});

test("cohort matrix distinguishes future, unknown, and confirmed zero and bounds historical evidence", async () => {
  const { buildCohortMatrix } = await import("../src/lib/analytics/cohort-matrix.ts");
  const rows = buildCohortMatrix({
    days: [{ date: "2026-01-01", insuredCount: 4 }, { date: "2026-01-12", insuredCount: 1 }, { date: "2026-03-05", insuredCount: 2 }],
    referenceMonth: "2026-03",
    from: "2026-01-10",
    to: "2026-03-31",
    periods: 4,
    verified: new Map([["2026-01", new Map([[0, { retained: 1, recovered: 0 }], [1, { retained: 0, recovered: 0 }], [2, { retained: 3, recovered: 0 }]])]]),
  });
  assert.deepEqual(rows[0], {
    month: "2026-01", insuredCount: 1, cells: [
      { status: "unknown" }, { status: "unknown" }, { status: "unknown" }, { status: "future" },
    ],
  });
  assert.deepEqual(rows[1].cells.map(cell => cell.status), ["unknown", "future", "future", "future"]);
  const complete = buildCohortMatrix({
    days: [{ date: "2026-01-01", insuredCount: 5 }],
    referenceMonth: "2026-04", periods: 3,
    verified: new Map([["2026-01", new Map([[0, { retained: 5, recovered: 0 }], [1, { retained: 0, recovered: 0 }], [2, { retained: 2, recovered: 2 }]])]]),
  });
  assert.deepEqual(complete[0].cells, [
    { status: "verified", retained: 5, recovered: 0, percent: 100 },
    { status: "verified", retained: 0, recovered: 0, percent: 0 },
    { status: "verified", retained: 2, recovered: 2, percent: 40 },
  ]);
});


test("an audit trend retains verified zeros, trims uncovered dates and marks gaps", async () => {
  const { buildAuditTrend } = await import("../src/components/analytics/operational-coverage.ts");
  assert.deepEqual(
    buildAuditTrend([
      { period: "2026-08", value: null },
      { period: "2026-09", value: 0 },
      { period: "2026-11", value: 25 },
      { period: "2026-12", value: null },
    ]),
    {
      first: "2026-09",
      last: "2026-11",
      observed: 2,
      rows: [
        { period: "2026-09", value: 0 },
        { period: "2026-10", value: null },
        { period: "2026-11", value: 25 },
      ],
    },
  );
  assert.deepEqual(buildAuditTrend([{ period: "2026-04", value: null }]), {
    first: undefined,
    last: undefined,
    observed: 0,
    rows: [],
  });
  const weekly = buildAuditTrend([
    { period: "2026-10-26", value: 1 },
    { period: "2026-11-02", value: 0 },
    { period: "2026-11-16", value: 4 },
  ]);
  assert.deepEqual(weekly.rows.map(({ period, value }) => [period, value]), [
    ["2026-10-26", 1], ["2026-11-02", 0], ["2026-11-09", null], ["2026-11-16", 4],
  ]);
});

test("a territorial absence requires public counts that account for the entire parent", async () => {
  const { territoriallyExhaustive } = await import("../src/components/analytics/geographic-coverage.ts");
  assert.equal(territoriallyExhaustive(12, [7, null, 5]), true);
  assert.equal(territoriallyExhaustive(12, [7, null, null]), false);
  assert.equal(territoriallyExhaustive(null, [7, 5]), false);
  assert.equal(territoriallyExhaustive(0, [null, null]), true);
  assert.equal(territoriallyExhaustive(7, [7, 5, null]), false);
});
