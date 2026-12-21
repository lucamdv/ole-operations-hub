import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";

const migrationDir = new URL("../supabase/migrations/", import.meta.url);
const pgliteModule = process.env.ENV_PGLITE_MODULE;

test(
  "a captura prospectiva só existe em homolog e congela a primeira posição",
  {
    skip:
      !pgliteModule && !process.env.ENV_REQUIRE_DATABASE_TESTS
        ? "Configure ENV_PGLITE_MODULE para validar a migração em PostgreSQL descartável."
        : false,
  },
  async () => {
    const migration = (await readdir(migrationDir)).find((file) =>
      file.endsWith("_analytics_receipt_forecast_snapshots.sql"),
    );
    assert.ok(migration, "migração de captura prospectiva ausente");
    assert.ok(pgliteModule, "ENV_REQUIRE_DATABASE_TESTS exige ENV_PGLITE_MODULE");
    const { PGlite } = await import(pathToFileURL(pgliteModule).href);
    const db = await PGlite.create();
    try {
      assert.match(
        (await db.query("SELECT version() AS version")).rows[0].version,
        /^PostgreSQL 17\./,
      );
      await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA homolog;
      GRANT USAGE ON SCHEMA homolog TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA homolog GRANT ALL ON TABLES TO anon, authenticated, service_role;
    `);
      await db.exec(await readFile(new URL(migration, migrationDir), "utf8"));
      const snapshot = "homolog.analytics_receipt_forecast_snapshots";
      const { rows: relation } = await db.query(`
      SELECT to_regclass('public.analytics_receipt_forecast_snapshots') AS public_table,
             relrowsecurity AS rls
      FROM pg_class WHERE oid = '${snapshot}'::regclass
    `);
      assert.deepEqual(relation, [{ public_table: null, rls: true }]);
      const today = `(statement_timestamp() AT TIME ZONE 'America/Fortaleza')::date`;
      const month = `date_trunc('month', ${today})::date`;
      const insert = (regular, asOf = today, start = month) => `
      INSERT INTO ${snapshot} (
        month, as_of, threshold_days, regular_usd_cents, at_risk_usd_cents, estimated_usd_cents, status
      ) VALUES (${start}, ${asOf}, 10, ${regular}, 200, 300, 'partial')
      ON CONFLICT (month) DO NOTHING RETURNING regular_usd_cents
    `;

      for (const role of ["anon", "authenticated"]) {
        await db.exec(`SET ROLE ${role}`);
        await assert.rejects(db.query(`SELECT * FROM ${snapshot}`), { code: "42501" });
        await assert.rejects(db.query(insert(500)), { code: "42501" });
      }

      await db.exec("SET ROLE service_role");
      await assert.rejects(db.query(insert(500, `${today} - 1`)), { code: "23514" });
      await assert.rejects(db.query(insert(500, today, `(${month} + interval '1 month')::date`)), {
        code: "23514",
      });
      await assert.rejects(db.query(insert(-10)), { code: "23514" });
      await assert.rejects(
        db.query(`INSERT INTO ${snapshot} (captured_at) VALUES ('2026-01-01')`),
        {
          code: "42501",
        },
      );
      const attempts = await Promise.all([db.query(insert(500)), db.query(insert(900))]);
      assert.equal(attempts.flatMap(({ rows }) => rows).length, 1);
      const first = Number(attempts.flatMap(({ rows }) => rows)[0].regular_usd_cents);
      const { rows } = await db.query(`SELECT regular_usd_cents, status FROM ${snapshot}`);
      assert.deepEqual(
        rows.map((row) => [Number(row.regular_usd_cents), row.status]),
        [[first, "partial"]],
      );
      await assert.rejects(db.query(`UPDATE ${snapshot} SET regular_usd_cents = 900`), {
        code: "42501",
      });
      await assert.rejects(db.query(`DELETE FROM ${snapshot}`), { code: "42501" });
      await assert.rejects(db.exec(`TRUNCATE ${snapshot}`), { code: "42501" });
      assert.equal((await db.query(insert(850))).rows.length, 0);
      assert.equal(
        Number(
          (await db.query(`SELECT regular_usd_cents FROM ${snapshot}`)).rows[0].regular_usd_cents,
        ),
        first,
      );

      await db.exec("RESET ROLE");
      const cohortMigration = (await readdir(migrationDir)).find((file) =>
        file.endsWith("_analytics_receipt_forecast_population.sql"),
      );
      assert.ok(cohortMigration, "migração de população prospectiva ausente");
      await db.exec(await readFile(new URL(cohortMigration, migrationDir), "utf8"));
      await db.exec("SET ROLE service_role");
      assert.deepEqual((await db.query(`SELECT population FROM ${snapshot}`)).rows, [
        { population: null },
      ]);
      const insertCohort = (json) =>
        insert(550)
          .replace("estimated_usd_cents, status", "estimated_usd_cents, status, population")
          .replace("'partial')", `'partial', '${json}')`);
      await assert.rejects(db.query(insertCohort("{}")), { code: "23514" });
      assert.equal((await db.query(insertCohort("[]"))).rows.length, 0);
      await assert.rejects(db.query(`UPDATE ${snapshot} SET population = '[]'`), { code: "42501" });
      await db.exec("SET ROLE authenticated");
      await assert.rejects(db.query(`SELECT population FROM ${snapshot}`), { code: "42501" });
      await db.exec("RESET ROLE");
      await db.exec(`DELETE FROM ${snapshot}`);
      await db.exec("SET ROLE service_role");
      const sample = '[{"key":"billing:fixture:1","dueDate":"2026-11-10","date":null,"usdCents":750}]';
      assert.equal((await db.query(insertCohort(sample))).rows.length, 1);
      assert.deepEqual((await db.query(`SELECT population FROM ${snapshot}`)).rows, [
        { population: JSON.parse(sample) },
      ]);
    } finally {
      await db.close();
    }
  },
);

test("mantém ausências, projeções parciais e caixa por competência na comparação", async () => {
  const { compareReceiptForecastMonths } =
    await import("../src/lib/analytics/receipt-forecast-store.server.ts");
  const reference = "2026-11-26";
  const evidence = {
    asOf: reference,
    forecast: {
      months: [
        {
          month: "2026-11",
          regularUsdCents: 500,
          atRiskUsdCents: 100,
          estimatedUsdCents: 80,
          status: "partial",
        },
        {
          month: "2026-12",
          regularUsdCents: 100,
          atRiskUsdCents: 0,
          estimatedUsdCents: 100,
          status: "complete",
        },
        {
          month: "2027-01",
          regularUsdCents: 0,
          atRiskUsdCents: 0,
          estimatedUsdCents: 0,
          status: "unavailable",
        },
      ],
    },
    receipts: {
      days: [
        { date: "2026-10-12", usdCents: 300, payments: 1 },
        { date: "2026-11-01", usdCents: 250, payments: 1 },
        { date: "2026-11-26", usdCents: 400, payments: 2 },
      ],
      status: "partial",
      unallocated: 1,
    },
  };
  const initial = [
    {
      month: "2026-11",
      asOf: "2026-11-03",
      usdCents: 800,
      estimatedUsdCents: 200,
      status: "complete",
      thresholdDays: 10,
    },
  ];
  const rows = compareReceiptForecastMonths(evidence, initial, 10);
  assert.deepEqual(rows.map(({ curve, ...row }) => row), [
    {
      month: "2026-10",
      initial: null,
      revised: null,
      remaining: null,
      remainingInCohort: false,
      cohort: null,
      realized: { usdCents: 300, status: "partial" },
    },
    {
      month: "2026-11",
      initial: {
        asOf: "2026-11-03",
        usdCents: 800,
        estimatedUsdCents: 200,
        status: "complete",
        thresholdDays: 10,
      },
      revised: null,
      cohort: null,
      remainingInCohort: false,
      remaining: {
        asOf: reference,
        usdCents: 600,
        estimatedUsdCents: 80,
        status: "partial",
        thresholdDays: 10,
      },
      realized: { usdCents: 650, status: "partial" },
    },
    {
      month: "2026-12",
      initial: null,
      revised: null,
      cohort: null,
      remainingInCohort: false,
      remaining: {
        asOf: reference,
        usdCents: 100,
        estimatedUsdCents: 100,
        status: "complete",
        thresholdDays: 10,
      },
      realized: null,
    },
    { month: "2027-01", initial: null, revised: null, remaining: null, remainingInCohort: false, realized: null, cohort: null },
  ]);
  assert.deepEqual(rows[1].curve.find(({ date }) => date === reference), {
    date: reference, initialUsdCents: null, revisedUsdCents: null, realizedUsdCents: 650,
  });
  assert.equal(rows[1].curve.find(({ date }) => date > reference).realizedUsdCents, null);
  assert.equal(rows[0].curve.at(-1).realizedUsdCents, 300);
  assert.deepEqual(rows[2].curve, []);
});
