import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const modulePath = process.env.ENV_PGLITE_MODULE;
const migration = new URL(
  "../supabase/migrations/20261126200003_analytics_portfolio_positions.sql",
  import.meta.url,
);

test("posições efetivas ficam em homolog, são prospectivas e não admitem alterações", {
  skip: !modulePath && process.env.ENV_REQUIRE_DATABASE_TESTS !== "1",
}, async () => {
  assert.ok(modulePath);
  const { PGlite } = await import(pathToFileURL(modulePath).href);
  const database = new PGlite();
  try {
    await database.exec(`
      CREATE SCHEMA homolog;
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      GRANT USAGE ON SCHEMA homolog TO service_role, authenticated, anon;
      CREATE TABLE public.policies (value text);
      INSERT INTO public.policies VALUES ('baseline');
    `);
    await database.exec(await readFile(migration, "utf8"));
    assert.equal((await database.query("SELECT to_regclass('public.analytics_portfolio_positions') AS relation")).rows[0].relation, null);
    await database.exec("SET ROLE authenticated");
    await assert.rejects(database.query("SELECT * FROM homolog.analytics_portfolio_positions"), { code: "42501" });
    await database.exec("SET ROLE service_role");
    const capture = `INSERT INTO homolog.analytics_portfolio_positions
      (as_of, active_policies, suspended_policies, cancelled_policies, assessed_policies, delinquent_policies, threshold_days)
      VALUES ((statement_timestamp() AT TIME ZONE 'America/Fortaleza')::date, 4, 2, 1, 3, 1, 15)
      ON CONFLICT (as_of) DO NOTHING RETURNING active_policies`;
    assert.deepEqual((await database.query(capture)).rows, [{ active_policies: 4 }]);
    assert.deepEqual((await database.query(capture)).rows, []);
    await assert.rejects(database.query(capture.replace("::date, 4", "::date - 1, 4")), { code: "23514" });
    await assert.rejects(database.query(capture.replace("4, 2, 1, 3, 1", "4, 2, 1, 3, 4")), { code: "23514" });
    await assert.rejects(database.query("UPDATE homolog.analytics_portfolio_positions SET active_policies=9"), { code: "42501" });
    await assert.rejects(database.query("DELETE FROM homolog.analytics_portfolio_positions"), { code: "42501" });
    await database.exec("RESET ROLE");
    assert.deepEqual((await database.query("SELECT * FROM public.policies")).rows, [{ value: "baseline" }]);
  } finally {
    await database.close();
  }
});
