import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

// Run with a dedicated authenticated QA session. Never commit its storage state.
// COCKPIT_QA_URL and COCKPIT_QA_STORAGE must point to the isolated test target and session.
const base = new URL(process.env.COCKPIT_QA_URL ?? "http://127.0.0.1:4309");
assert.notEqual(base.hostname, "olexcockpit.vercel.app", "Use uma candidata sem domínio oficial");
const require = createRequire(process.env.COCKPIT_QA_PLAYWRIGHT_PACKAGE ?? import.meta.url);
const { chromium } = require("playwright");
const viewportCases = [[1920, 1080], [1366, 768], [1280, 720], [1024, 689], [768, 1024], [390, 844], [485, 689]];
const reflowCases = [0.9, 1.1, 1.25].map(scale => [Math.floor(1366 / scale), Math.floor(768 / scale)]);

function dimensions(page) {
  return page.evaluate(() => {
    const root = document.scrollingElement;
    const main = document.querySelector("[data-app-scroll]");
    const dialog = document.querySelector('[data-analytics-panel="cohorts"][role="dialog"]');
    return {
      rootHeight: root.scrollHeight, viewHeight: root.clientHeight,
      rootWidth: root.scrollWidth, viewWidth: root.clientWidth,
      rootScroll: root.scrollTop, windowScroll: window.scrollY,
      mainScroll: main.scrollTop, mainHeight: main.clientHeight, mainContentHeight: main.scrollHeight,
      mainOverflow: getComputedStyle(main).overflowY,
      dialogOverflow: dialog ? getComputedStyle(dialog).overflowY : null,
    };
  });
}

function assertRoot(snapshot) {
  assert.ok(snapshot.rootHeight - snapshot.viewHeight <= 1, JSON.stringify(snapshot));
  assert.ok(snapshot.rootWidth - snapshot.viewWidth <= 1, JSON.stringify(snapshot));
  assert.equal(snapshot.rootScroll, 0);
  assert.equal(snapshot.windowScroll, 0);
}

test("shell autenticado mantém a rolagem na área correta antes e depois da expansão", {timeout: 240_000}, async () => {
  const browser = await chromium.launch({ channel: process.env.COCKPIT_QA_BROWSER || undefined });
  try {
    for (const [width, height] of [...viewportCases, ...reflowCases]) {
      const context = await browser.newContext({viewport: {width, height}, storageState: process.env.COCKPIT_QA_STORAGE});
      try {
        const page = await context.newPage();
        await page.goto(new URL("/analytics", base).href);
        await page.getByRole("tab", {name: "Carteira", exact: true}).click();
        const opener = page.getByRole("button", {name: "Expandir Retenção por cobertura paga", exact: true});
        await opener.scrollIntoViewIfNeeded();
        const before = await dimensions(page);
        assertRoot(before);
        assert.equal(before.mainOverflow, "auto");
        assert.ok(before.mainContentHeight > before.mainHeight);
        await opener.click();
        const dialog = page.getByRole("dialog", {name: "Retenção por cobertura paga", exact: true});
        await dialog.waitFor();
        const close = dialog.getByRole("button", {name: "Fechar", exact: true});
        await close.focus();
        const expanded = await dimensions(page);
        assertRoot(expanded);
        assert.equal(expanded.mainOverflow, "hidden");
        assert.equal(expanded.dialogOverflow, "auto");
        await page.keyboard.press("PageDown");
        assertRoot(await dimensions(page));
        await page.keyboard.press("Escape");
        await dialog.waitFor({state: "detached"});
        const restored = await dimensions(page);
        assertRoot(restored);
        assert.equal(restored.mainScroll, before.mainScroll);
        await page.waitForFunction(() => document.activeElement === document.querySelector(
          '[data-analytics-panel="cohorts"] [data-analytics-expand]',
        ));
        await page.mouse.move(width / 2, height * 0.65);
        await page.mouse.wheel(0, -450);
        assertRoot(await dimensions(page));
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});
