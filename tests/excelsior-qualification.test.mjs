import assert from "node:assert/strict";
import { test } from "node:test";
import { handleExcelsiorQualification } from "../src/lib/excelsior-qualification.server.ts";

test("qualificação externa usa somente o Preview exato e oculta tokens e documentos", async t => {
  const env = {
    VERCEL: "1", VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "feat/analytics-v2",
    VERCEL_GIT_COMMIT_SHA: "a".repeat(40), VERCEL_REGION: "gru1", VERCEL_URL: "private-preview.vercel.app",
    EXCELSIOR_API_USERNAME: "fixture-user", EXCELSIOR_API_PASSWORD: "fixture-password",
  };
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const reference = "123456789012345678901234000000";
  const issuance = { numero_apolice: reference, data_emissao: "2026-12-14T15:35:30.103121Z" };
  const installment = { numero_documento: reference, numero_parcela: "01", data_vencimento: "2026-12-14" };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url.origin, "https://api.sistemaexcelsior.com.br");
    assert.equal(init.redirect, "error");
    calls.push(url.pathname);
    if (url.pathname === "/v1/login") {
      assert.equal(init.method, "POST");
      return Response.json({ token: "fixture-bearer" });
    }
    assert.equal(init.method, "GET");
    assert.equal(init.headers.Authorization, "Bearer fixture-bearer");
    if (url.pathname === "/backoffice/ro/emissao/") return Response.json([issuance]);
    if (url.pathname.includes("/contratos/")) return Response.json({ ultimo_endosso: "1" });
    if (url.pathname.includes("/ro/emissao/")) return Response.json({ apolice: issuance });
    if (url.pathname === "/backoffice/cobranca/parcelas/") return Response.json([installment]);
    if (url.pathname === `/backoffice/cobranca/parcelas/${reference}/1`) return Response.json([installment]);
    assert.fail("Rota não permitida");
  });

  const route = section => new Request(`https://private-preview.vercel.app/api/excelsior-qualification?section=${section}`);
  assert.equal((await handleExcelsiorQualification(route("issuance"))).status, 404);
  process.env.VERCEL_ENV = "preview";
  assert.equal((await handleExcelsiorQualification(new Request("https://example.test/?section=issuance"))).status, 404);
  assert.equal((await handleExcelsiorQualification(route("other"))).status, 400);
  assert.equal(calls.length, 0);

  for (const section of ["issuance", "billing"]) {
    const response = await handleExcelsiorQualification(route(section));
    const text = await response.text();
    assert.equal(response.status, 200, text);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.doesNotMatch(text, new RegExp(`fixture-user|fixture-password|fixture-bearer|${reference}`));
    assert.equal(Object.values(JSON.parse(text).results).length, 4);
  }
  assert.equal(calls.length, 8);
});
