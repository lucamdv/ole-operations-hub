import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const hooks = registerHooks({
  load(url, context, next) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (url.endsWith(".tsx")) return {
      format: "module",
      source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
      }).outputText,
      shortCircuit: true,
    };
    return next(url, context);
  },
});
let Panel;
try {
  ({ PaymentTimePanel: Panel } = await import("../src/components/analytics/payment-time-panel.tsx"));
} finally {
  hooks.deregister();
}

const baseline = {
  summary: {
    meanDays: 0.25,
    medianDays: 0.125,
    sameDayPercent: 75,
    analyzed: 4,
    excluded: 1,
    coveragePercent: 80,
    missingEvidence: 1,
    negative: 0,
    unverified: 0,
    unclassified: 0,
  },
  deltaDays: null,
  months: [],
  undatedExcluded: 0,
  unclassifiedExcluded: 0,
};
const render = (data) => renderToStaticMarkup(createElement(Panel, { data, scope: ["Geral", "Todas"] }));

test("o TMP em um único mês exibe a observação compacta e exportação agregada", () => {
  const html = render({
    ...baseline,
    months: [{ month: "2026-07", ...baseline.summary }],
    undatedExcluded: 2,
  });
  assert.match(html, /Um mês com pagamentos analisados/);
  assert.match(html, /0,3/);
  assert.match(html, /75,0%/);
  assert.match(html, /80,0%/);
  assert.match(html, /Detalhar por mês/);
  assert.match(html, /sem competência de quitação/);
  assert.match(html, /Como é calculado/);
  assert.equal((html.match(/data-analytics-table/g) ?? []).length, 2);
  assert.doesNotMatch(html, /variação|período anterior/i);
  assert.doesNotMatch(html, /recharts-responsive-container/);
});

test("o TMP omite valores sem evidência e mantém o total excluído", () => {
  const html = render({
    ...baseline,
    summary: {
      ...baseline.summary,
      meanDays: null, medianDays: null, sameDayPercent: null, analyzed: 0, excluded: 2, coveragePercent: 0,
      negative: 1,
    },
  });
  assert.match(html, /Sem datas suficientes para calcular o TMP/);
  assert.match(html, /Excluídos/);
  assert.match(html, /1 quitação anterior à emissão/);
  assert.doesNotMatch(html, /recharts-responsive-container/);
});

test("o TMP usa a variação semântica de redução e inclui série mensal com lacunas", () => {
  const html = render({
    ...baseline,
    deltaDays: -1.25,
    months: [
      { month: "2026-04", ...baseline.summary },
      { month: "2026-05", meanDays: null, medianDays: null, analyzed: 0, excluded: 1, sameDayPercent: null, coveragePercent: 0 },
      { month: "2026-06", ...baseline.summary },
    ],
  });
  assert.match(html, /text-success/);
  assert.match(html, /abaixo do período anterior/);
  assert.match(html, /recharts-responsive-container/);
  assert.match(html, /Mai de 2026/);
});
