import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import puppeteer from "puppeteer-core";
import { startPrivacyFixture } from "../../../../tests/privacy/fixture.ts";
import { until, toggle } from "../../../../tests/privacy/browser-helpers.mjs";
import { personalDisplaysPlugin } from "../../../../scripts/build/personal-displays.ts";
import { registerCaseFixture, verifyCaseScreens, verifyDpWorkersScreen } from "./case-browser.mjs";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
await mkdir("scratch/verification", { recursive: true });
const output = await mkdtemp(path.join("scratch/verification", "sirius-case-privacy-"));
console.log(`Case privacy verification output: ${output}`);
const fixture = await startPrivacyFixture();
const { requests: dpRequests } = registerCaseFixture(fixture.app);
fixture.app.get("/api/auth/user", (_req, res) => res.json({
  user: { id: "fixture-admin", email: null, firstName: "Fixture", lastName: "User", isActive: true },
  permissions: ["staff", "admin"], components: ["sitespecific.bao"],
  masquerade: { isMasquerading: false },
  timezone: { systemTimeZone: "UTC", userTimeZone: null, allowUserTimezones: false },
}));
fixture.app.get("/api/entity-files", (_req, res) => res.json({ files: [] }));
fixture.app.get("/api/variables/by-name/:name", (_req, res) => res.json(""));
fixture.app.get("/api/options/:name", (_req, res) => res.json([]));
fixture.app.get("/api/trust-benefits", (_req, res) => res.json([]));
fixture.app.get("/api/plugins/:kind", (_req, res) => res.json([]));
const html = fileURLToPath(new URL("./browser.html", import.meta.url));
const vite = await createServer({
  configFile: false, envFile: false, root, cacheDir: path.join(root, "node_modules/.vite-bao-case-privacy"),
  optimizeDeps: { entries: [html], holdUntilCrawlEnd: false },
  plugins: [personalDisplaysPlugin(), {
    name: "fixture-only-tab-access", enforce: "pre",
    transform(_code, id) {
      if (!id.endsWith("/client/src/hooks/useTabAccess.ts")) return null;
      return { code: "export const useTabAccess = () => ({ tabs: [], getActiveRoot: () => undefined });", map: null };
    },
  }, react()],
  resolve: { alias: { "@": path.join(root, "client/src"), "@shared": path.join(root, "shared") } },
  appType: "custom", server: { middlewareMode: true, hmr: false,
    watch: { ignored: ["**/.local/**", "**/artifacts/**", "**/generated-artifacts/**", "**/scratch/**"] } },
});
for (const route of ["/cobra/cases", "/cobra/cases/:id", "/bao/cases", "/bao/cases/:id", "/bao/dp/workers", "/shared-cases"]) {
  fixture.app.get(route, async (_req, res) => res.type("html")
    .send(await vite.transformIndexHtml(route, readFileSync(html, "utf8"))));
}
fixture.app.use(vite.middlewares);
let browser;
let page;
try {
  const executablePath = ["/repl/tools/bin/chromium", "/usr/bin/chromium"].find(existsSync);
  assert.ok(executablePath, "Chromium is required for fictional browser verification.");
  browser = await puppeteer.launch({ executablePath, headless: true, pipe: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setCookie({ name: "fixture", value: "presenter", url: fixture.origin });
  await page.goto(`${fixture.origin}/cobra/cases`, { waitUntil: "networkidle0", timeout: 120000 });
  await until(page, '[data-testid="text-case-covered-cobra-fixture"]', "Casey Lancaster");
  await toggle(page);
  await verifyCaseScreens({ page, fixture });
  await verifyDpWorkersScreen({ page, fixture, requests: dpRequests });
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(output, "bao-personal-displays.png"), fullPage: true });
  console.log("PASS owned case and Domestic Partner names, links, billing details, filtering and disabled-mode restoration.");
} catch (error) {
  await page?.screenshot({ path: path.join(output, "failure.png") }).catch(() => undefined);
  console.error("Case fixture page:", await page?.evaluate(() => document.body.innerText.slice(0, 2500)).catch(() => ""));
  throw error;
} finally {
  await browser?.close();
  await Promise.race([vite.close(), new Promise(resolve => setTimeout(resolve, 3000))]);
  await fixture.close();
}
