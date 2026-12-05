import assert from "node:assert/strict";
import path from "node:path";
import { existsSync } from "node:fs";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import puppeteer from "puppeteer-core";
import { getAllSystemHelps, findSystemHelpsForPath } from "../../server/help/system";
import { alterHooks } from "../../shared/alter";
import { fileURLToPath } from "node:url";

// Run: node --import tsx tests/help/browser.mts
// No application sessions, database reads/writes, or auth changes.
const root = process.cwd();
const local = { id: "fixture-local", source: "config", paths: ["/config/helps"],
  summary: "Local procedure remains intact.", details: "<p>Local content.</p>" };
const cases = [
  ["/employers/fixture/wizards", "system:employer-upload-launcher"],
  ["/wizards/fixture", "system:shared-wizard-runner"],
  ["/ea/fixture/payments/new", "system:staff-payment-entry"],
  ["/ea/fixture/payments/new/check", "system:staff-payment-entry"],
] as const;
const imageCases = [
  ["/config/entity-files", "system:entity-files-configuration"],
  ["/admin/letter-templates/fixture", "system:studio-public-images"],
  ["/bulk/fixture/message", "system:studio-public-images"],
  ["/workers/fixture/comm/send-email", "system:studio-public-images"],
  ["/config/email", "system:studio-public-images"],
] as const;
/** Shared transport for the existing core and component-owned help checks. */
export async function verifyHelpBrowser(options: {
  cases: readonly (readonly [string, string])[];
  nearMisses: readonly string[];
  minimumHeadings: number;
  assertDetails: (text: string, id: string) => void;
}) {
const selectedCases = options.cases;
const server = await createServer({
  configFile: false, envFile: false, root,
  cacheDir: path.join(root, "node_modules/.vite-help-fixture"),
  plugins: [react(), { name: "help-fixture", configureServer(vite) {
    vite.middlewares.use((req, _res, next) => {
      if (req.headers.accept?.includes("text/html")) req.url = "/tests/help/browser.html";
      next();
    });
  } }],
  resolve: { alias: { "@": path.join(root, "client/src"), "@shared": path.join(root, "shared") } },
  optimizeDeps: { entries: [path.join(root, "tests/help/browser.html")], holdUntilCrawlEnd: false },
  server: { host: "127.0.0.1", port: 5196, strictPort: true, hmr: false,
    watch: { ignored: ["**/.local/**", "**/artifacts/**", "**/generated-artifacts/**"] } },
});
let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
try {
  await server.listen();
  browser = await puppeteer.launch({
    executablePath: ["/repl/tools/bin/chromium", "/usr/bin/chromium"].find(existsSync),
    headless: true, pipe: true, timeout: 60_000, args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.setRequestInterception(true);
  page.on("request", async request => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/")) return void request.continue();
    assert.equal(request.method(), "GET", "Help verification must never mutate data");
    let data: unknown;
    if (url.pathname === "/api/helps/lookup") {
      const route = url.searchParams.get("path")!;
      data = [...findSystemHelpsForPath(route), ...(route === "/config/helps" ? [local] : [])];
    } else if (url.pathname === "/api/helps") data = [...getAllSystemHelps(), local];
    else {
      errors.push(`Unexpected API ${url.pathname}`); data = {};
    }
    await request.respond({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
  });
  for (const width of [1280, 390]) {
    await page.setViewport({ width, height: 900 });
    for (const [route, id] of selectedCases) {
      await page.goto(`http://127.0.0.1:5196${route}`, { waitUntil: "domcontentloaded" });
      const summary = `[data-testid="help-summary-${id}"]`;
      await page.waitForSelector(summary);
      assert.ok((await page.$eval(summary, el => el.textContent))!.length > 20);
      await page.click(`[data-testid="button-help-more-${id}"]`);
      await page.waitForSelector('[data-testid="text-help-details"]');
      const text = await page.$eval('[data-testid="text-help-details"]', el => el.textContent!);
      options.assertDetails(text, id);
      assert.equal(await page.$$eval('[data-testid="text-help-details"] h3', nodes => nodes.length) >= options.minimumHeadings, true);
      assert.equal(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true);
    }
  }
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:5196/config/helps", { waitUntil: "domcontentloaded" });
  for (const [, id] of selectedCases) {
    await page.waitForSelector(`[data-testid="row-help-${id}"]`);
    assert.equal(await page.$eval(`[data-testid="badge-help-system-${id}"]`, el => el.textContent), "System");
    assert.equal(await page.$eval(`[data-testid="text-help-builtin-${id}"]`, el => el.textContent), "Built-in");
    assert.equal(await page.$(`[data-testid="button-edit-help-${id}"]`), null);
  }
  assert.match(await page.$eval('[data-testid="row-help-fixture-local"]', el => el.textContent!), /Local procedure remains intact/);
  for (const route of options.nearMisses) {
    await page.goto(`http://127.0.0.1:5196${route}`, { waitUntil: "networkidle0" });
    for (const [, id] of selectedCases) assert.equal(await page.$(`[data-testid="help-summary-${id}"]`), null);
  }
  assert.deepEqual(errors, []);
  console.log("PASS: selected help entries, real Help dialogs at desktop/mobile widths, built-in listing, local coexistence, and near misses");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await Promise.race([server.close(), new Promise((_, reject) => setTimeout(() => reject(new Error("Vite shutdown timed out")), 10_000))]);
}
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.slice(2).some(arg => arg !== "--public-images")) {
    throw new Error("Unknown help-browser mode; optional workflow checks live with their component.");
  }
  alterHooks.close({ isKnown: () => true, isEnabled: () => false, isEnabledSync: () => false });
  await verifyHelpBrowser({
    cases: process.argv.includes("--public-images") ? imageCases : cases,
    minimumHeadings: 4,
    nearMisses: ["/employers/fixture/wizards/extra", "/ea/fixture/payments", "/ea/fixture/payments/newish"],
    assertDetails(text, id) {
      if (id === "system:studio-public-images" || id === "system:entity-files-configuration") {
        for (const pattern of [/PNG\/JPEG/, /public/i, /cancel/i, /owner/i]) assert.match(text, pattern);
      } else if (id === "system:staff-payment-entry") {
        for (const pattern of [/Select image/, /Retry attachment/, /do not create another payment/, /Cancel uploads nothing/]) assert.match(text, pattern);
      } else {
        for (const pattern of [/validation/i, /Process/i, /reopen/i]) assert.match(text, pattern);
      }
    },
  });
}
