import assert from "node:assert/strict";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import puppeteer from "puppeteer-core";
import { getAllSystemHelps } from "../../server/help/system";
import { resolvePageHelp } from "../../server/help/resolver";
import { likePatternMatches } from "../../server/help/path-match";
import { alterHooks } from "../../shared/alter";
import type { HelpAudience } from "../../shared/help";

// Run: node --import tsx tests/help/browser.mts
// No application sessions, database reads/writes, or auth changes.
const root = process.cwd();
const local = {
  id: "fixture-local",
  source: "config" as const,
  paths: ["/config/helps", "/employers/%/wizards"],
  summary: "Local procedure remains intact.",
  details: "<p>Local organization procedure content.</p>",
};

type HelpBrowserCase =
  | readonly [string, string]
  | readonly [string, string, HelpAudience, string | null];

const coreCases: readonly HelpBrowserCase[] = [
  ["/employers/fixture/wizards", "system:employer-upload-launcher", "staff", null],
  ["/employers/fixture/wizards", "system:employer-upload-launcher-employer", "employer", null],
  ["/workers/fixture/ledger/accounts", "system:admin-assisted-worker-payment", "admin", null],
  ["/workers/fixture/ledger/accounts", "system:worker-ledger-accounts-self", "worker", null],
  ["/wizards/fixture", "system:bao-monthly-hours-wizard", "staff", "bao_monthly_hours"],
  ["/wizards/fixture", "system:shared-wizard-runner", "admin", "btu_worker_import"],
  ["/ea/fixture/payments/new", "system:staff-payment-entry", "staff", null],
  ["/ea/fixture/payments/new/check", "system:staff-payment-entry", "staff", null],
];

const imageCases: readonly HelpBrowserCase[] = [
  ["/config/entity-files", "system:entity-files-configuration", "admin", null],
  ["/admin/letter-templates/fixture", "system:letter-template-studio", "staff", null],
  ["/workers/fixture/comm/send-email", "system:direct-communications", "staff", null],
  ["/config/email", "system:email-message-defaults", "admin", null],
];

/** Shared transport for the existing core and component-owned help checks. */
export async function verifyHelpBrowser(options: {
  cases: readonly HelpBrowserCase[];
  nearMisses: readonly string[];
  minimumHeadings: number;
  assertDetails: (text: string, id: string) => void;
}) {
  const selectedCases = options.cases;
  let currentAudience: HelpAudience = "admin";
  let currentWizardType: string | null = null;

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
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.setRequestInterception(true);
    page.on("request", async (request) => {
      const url = new URL(request.url());
      if (!url.pathname.startsWith("/api/")) return void request.continue();
      assert.equal(request.method(), "GET", "Help verification must never mutate data");
      let data: unknown;
      if (url.pathname === "/api/helps/lookup") {
        const route = url.searchParams.get("path")!;
        const localMatches = local.paths.some((p) => likePatternMatches(p, route)) ? [local] : [];
        data = resolvePageHelp({
          path: route,
          audience: currentAudience,
          context: { wizardType: currentWizardType },
          systemEntries: getAllSystemHelps() as any,
          localEntries: localMatches,
        }).resolved;
      } else if (url.pathname === "/api/helps/preview") {
        const route = url.searchParams.get("path")!;
        const audience = (url.searchParams.get("audience") || "admin") as HelpAudience;
        const wizardType = url.searchParams.get("wizardType") || null;
        const localMatches = local.paths.some((p) => likePatternMatches(p, route)) ? [local] : [];
        const { resolved, competing } = resolvePageHelp({
          path: route,
          audience,
          context: { wizardType },
          systemEntries: getAllSystemHelps() as any,
          localEntries: localMatches,
          previewMode: true,
        });
        data = {
          path: route,
          audience,
          wizardType,
          resolved,
          competing,
          localMatches,
          availableWizardTypes: ["bao_care_incentives", "bao_exemptions", "bao_monthly_hours", "trust_provider_edi"],
        };
      } else if (url.pathname === "/api/helps") {
        data = [...getAllSystemHelps(), local];
      } else {
        errors.push(`Unexpected API ${url.pathname}`);
        data = {};
      }
      await request.respond({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
    });

    for (const width of [1280, 390]) {
      await page.setViewport({ width, height: 900 });
      for (const entry of selectedCases) {
        const [route, id] = entry;
        currentAudience = entry.length === 4 ? entry[2] : "admin";
        currentWizardType = entry.length === 4 ? entry[3] : (route.startsWith("/wizards/") ? "btu_worker_import" : null);
        await page.goto(`http://127.0.0.1:5196${route}`, { waitUntil: "domcontentloaded" });
        const summary = `[data-testid="help-summary-${id}"]`;
        await page.waitForSelector(summary);
        const bannerCount = await page.$$eval('[data-testid^="help-summary-"]', (els) => els.length);
        assert.equal(bannerCount, 1, `Expected 1 banner on ${route} (${currentAudience}), found ${bannerCount}`);
        await page.click(`[data-testid="button-help-more-${id}"]`);
        await page.waitForSelector('[data-testid="text-help-details"]');
        const text = await page.$eval('[data-testid="text-help-details"]', (el) => el.textContent!);
        options.assertDetails(text, id);
        assert.equal(await page.$$eval('[data-testid="text-help-details"] h3', (nodes) => nodes.length) >= options.minimumHeadings, true);
        if (route === "/employers/fixture/wizards") {
          await page.waitForSelector('[data-testid="section-local-help-supplements"]');
          const localText = await page.$eval('[data-testid="section-local-help-supplements"]', (el) => el.textContent!);
          assert.match(localText, /Organization Procedures/);
          assert.match(localText, /Local organization procedure content/);
        }
        assert.equal(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true);
      }
    }

    currentAudience = "admin";
    currentWizardType = null;
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto("http://127.0.0.1:5196/config/helps", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="card-help-resolution-preview"]');
    await page.click('[data-testid="button-run-help-preview"]');
    await page.waitForSelector('[data-testid="container-preview-result"]');
    assert.match(
      await page.$eval('[data-testid="text-preview-reason"]', (el) => el.textContent!),
      /shared-wizard-runner/,
    );
    for (const entry of selectedCases) {
      const id = entry[1];
      await page.waitForSelector(`[data-testid="row-help-${id}"]`);
      assert.equal(await page.$eval(`[data-testid="badge-help-system-${id}"]`, (el) => el.textContent), "System");
      assert.equal(await page.$eval(`[data-testid="text-help-builtin-${id}"]`, (el) => el.textContent), "Built-in");
      assert.equal(await page.$(`[data-testid="button-edit-help-${id}"]`), null);
    }
    assert.match(
      await page.$eval('[data-testid="row-help-fixture-local"]', (el) => el.textContent!),
      /Local procedure remains intact/,
    );
    for (const route of options.nearMisses) {
      await page.goto(`http://127.0.0.1:5196${route}`, { waitUntil: "networkidle0" });
      for (const entry of selectedCases) assert.equal(await page.$(`[data-testid="help-summary-${entry[1]}"]`), null);
    }

    assert.deepEqual(errors, []);
    console.log("PASS: single-banner help rendering, audience/wizard switching, same-dialog local supplements, desktop/mobile widths, and Resolution Preview");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    await Promise.race([server.close(), new Promise((_, reject) => setTimeout(() => reject(new Error("Vite shutdown timed out")), 10_000))]);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.slice(2).some((arg) => arg !== "--public-images")) {
    throw new Error("Unknown help-browser mode; optional workflow checks live with their component.");
  }
  alterHooks.close({ isKnown: () => true, isEnabled: () => false, isEnabledSync: () => false });
  await verifyHelpBrowser({
    cases: process.argv.includes("--public-images") ? imageCases : coreCases,
    minimumHeadings: 3,
    nearMisses: ["/employers/fixture/wizards/extra", "/ea/fixture/payments", "/ea/fixture/payments/newish"],
    assertDetails(text, id) {
      if (id === "system:entity-files-configuration" || id === "system:letter-template-studio" || id === "system:direct-communications" || id === "system:email-message-defaults") {
        for (const pattern of [/PNG\/JPEG|image/i, /public/i]) assert.match(text, pattern);
      } else if (id === "system:staff-payment-entry") {
        for (const pattern of [/Select image/, /Retry attachment/, /do not create another payment/, /Cancel uploads nothing/]) assert.match(text, pattern);
      } else {
        assert.ok(text.length > 40);
      }
    },
  });
}
