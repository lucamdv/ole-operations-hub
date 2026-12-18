import assert from "node:assert/strict";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import test from "node:test";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      if (!/\.(ts|js|mjs)$/.test(specifier) && context.parentURL?.includes("/src/")) {
        return next(specifier + ".ts", context);
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const result = next(url, context);
    if (result.format !== "module-typescript") return result;
    return {
      ...result,
      format: "module",
      source: stripTypeScriptTypes(String(result.source), { mode: "transform" }),
    };
  },
});
const { ExcelsiorMotorClient } = await import("../src/lib/excelsior/motor-client.server.ts");
hook.deregister();

const official = "https://api.sistemaexcelsior.com.br";
const retired = "https://servicos-excelsior-prod.azure-api.net";
const fakeDocument = "000000000000000000000000000001";

function configure(t, services, contracts) {
  const vars = {
    VERCEL_ENV: "production",
    EXCELSIOR_SERVICES_BASE_URL: services,
    EXCELSIOR_CONTRACTS_BASE_URL: contracts,
    EXCELSIOR_API_USERNAME: "fixture-user",
    EXCELSIOR_API_PASSWORD: "fixture-password",
    EXCELSIOR_SYSTEM_ID: "1009",
    EXCELSIOR_REQUEST_TIMEOUT_MS: "30000",
    EXCELSIOR_BILLING_REQUEST_TIMEOUT_MS: "120000",
  };
  const previous = Object.fromEntries(Object.keys(vars).map(name => [name, process.env[name]]));
  const set = values => {
    for (const [name, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
  set(vars);
  t.after(() => set(previous));
}

for (const [label, services, contracts] of [
  ["sem configuração", undefined, undefined],
  ["variável canônica", official, retired],
  ["host legado na variável canônica", retired, undefined],
  ["host legado no alias", undefined, retired],
  ["variável canônica vazia e alias legado", " ", retired],
]) {
  test(label + " usa o host oficial em todas as requisições", async t => {
    configure(t, services, contracts);
    const calls = [];
    const timeouts = [];
    t.mock.method(AbortSignal, "timeout", ms => {
      timeouts.push(ms);
      return new AbortController().signal;
    });
    t.mock.method(globalThis, "fetch", async (url, init) => {
      calls.push({ url: new URL(url), init });
      if (url.pathname === "/v1/login") return Response.json({ token: "fixture-token" });
      if (url.pathname.startsWith("/backoffice/ro/contratos/")) {
        return Response.json({ numero_apolice: fakeDocument });
      }
      return Response.json({});
    });
    const client = new ExcelsiorMotorClient();
    await client.listPolicies();
    await client.getContract(fakeDocument);
    await client.getIssuanceDocument(fakeDocument);
    await client.listOpenBilling();
    await client.getBillingDocument(fakeDocument);
    await client.listSettledBilling("2026-12-01", "2026-12-17");

    assert.deepEqual(
      calls.map(({ url }) => url.origin),
      Array(7).fill(official),
    );
    assert.deepEqual(
      calls.map(({ url }) => url.pathname),
      [
        "/v1/login",
        "/backoffice/ro/emissao/",
        "/backoffice/ro/contratos/" + fakeDocument,
        "/backoffice/ro/emissao/" + fakeDocument,
        "/backoffice/cobranca/parcelas/",
        "/backoffice/cobranca/parcelas/" + fakeDocument + "/1",
        "/backoffice/cobranca/parcelas/",
      ],
    );
    assert.equal(calls[0].init.method, "POST");
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      usuario: "fixture-user",
      senha: "fixture-password",
    });
    for (const { init } of calls.slice(1)) {
      assert.equal(init.method ?? "GET", "GET");
      assert.equal(new Headers(init.headers).get("Authorization"), "Bearer fixture-token");
    }
    assert.equal(calls[1].url.searchParams.get("sistema"), "1009");
    assert.deepEqual(Object.fromEntries(calls[4].url.searchParams), {
      tipo: "Emissao", quitacao: "Aberta", situacao: "Ativo", sistemaorigem: "1009",
    });
    assert.equal(calls[6].url.searchParams.get("inicio"), "2026-12-01");
    assert.equal(calls[6].url.searchParams.get("fim"), "2026-12-17");
    assert.equal(calls[6].url.searchParams.get("quitacao"), "Total");
    assert.equal(calls[6].url.searchParams.get("sistemaorigem"), "1009");
    assert.deepEqual(timeouts, [30000, 30000, 30000, 30000, 120000, 120000, 120000]);
    for (const { init } of calls) assert.equal(init.redirect, "manual");
  });
}

test("rejeita configuração fora da única origem antes de enviar credenciais", t => {
  configure(t, "https://outside.example.test/", undefined);
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw new Error("transporte inesperado");
  });
  assert.throws(() => new ExcelsiorMotorClient(), /origem oficial/i);
  assert.equal(fetch.mock.callCount(), 0);
});

test("redirecionamento ao host aposentado encerra a requisição", async t => {
  configure(t, official, undefined);
  const fetch = t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (init.redirect !== "manual") throw new Error("redirect não foi bloqueado");
    return new Response(null, { status: 302, headers: { Location: retired + "/v1/login" } });
  });
  await assert.rejects(() => new ExcelsiorMotorClient().listPolicies(), /HTTP 302/);
  assert.equal(fetch.mock.callCount(), 1);
});
