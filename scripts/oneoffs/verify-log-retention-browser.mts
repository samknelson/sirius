// One-time real-component browser verification. Isolated fixture HTTP only;
// no application sessions, records or auth settings are created/modified.
import assert from "node:assert/strict";
import path from "node:path";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import puppeteer from "puppeteer-core";
import { getAllSystemHelps, findSystemHelpsForPath } from "../../server/help/system";
import { alterHooks } from "../../shared/alter";
import { systemLogsTabTree } from "../../shared/tabRegistry";
import type { LogRetentionPolicy } from "../../shared/log-retention";

alterHooks.close({ isKnown: () => true, isEnabled: () => false, isEnabledSync: () => false });
const root = process.cwd();
const directory = "scratch/verification/log-retention";
const server = await createServer({
  configFile: false, envFile: false, root, cacheDir: path.join(root, "node_modules/.vite-retention-fixture"),
  plugins: [react(), { name: "retention-fixture", configureServer(vite) {
    vite.middlewares.use((req, _res, next) => {
      if (req.headers.accept?.includes("text/html")) req.url = `/${directory}/browser.html`;
      next();
    });
  } }],
  resolve: { alias: { "@": path.join(root, "client/src"), "@shared": path.join(root, "shared") } },
  optimizeDeps: { entries: [path.join(root, directory, "browser.html")], holdUntilCrawlEnd: false },
  server: { host: "127.0.0.1", port: 5197, strictPort: true, hmr: false },
});
let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
try {
  await server.listen();
  browser = await puppeteer.launch({ executablePath: "/repl/tools/bin/chromium", headless: true, pipe: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(120000);
  let policy: LogRetentionPolicy = { rules: [{ module: "zero", operation: "saved", retentionDays: 30 }] };
  let counts = [{ module: "audit", operation: "create", count: 10 }, { module: null, operation: "", count: 2 }];
  let countReads = 0, writes = 0, failCounts = false, failSave = false;
  await page.setRequestInterception(true);
  page.on("request", async request => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/")) return void request.continue();
    let data: unknown, status = 200;
    if (url.pathname === "/api/auth/user") data = {
      user: { id: "retention-fixture", email: "retention@example.invalid", firstName: null, lastName: null, isActive: true },
      permissions: ["admin", "staff"], components: [], masquerade: { isMasquerading: false },
      timezone: { systemTimeZone: "UTC", userTimeZone: null, allowUserTimezones: false },
    };
    else if (url.pathname === "/api/access/tabs") data = { tabs: systemLogsTabTree.map(tab => ({ tabId: tab.id, granted: true })) };
    else if (url.pathname === "/api/variables/by-name/log_entry_retention") {
      if (request.method() === "PUT") {
        writes++;
        if (failSave) { status = 500; data = { message: "Fixture save failed" }; }
        else { policy = JSON.parse(request.postData()!).value; data = { name: "log_entry_retention", value: policy }; }
      } else data = { name: "log_entry_retention", value: policy };
    }
    else if (url.pathname.startsWith("/api/variables/by-name/")) { status = 404; data = {}; }
    else if (url.pathname === "/api/logs/retention-counts") {
      countReads++;
      if (failCounts) { status = 500; data = { message: "Fixture count failure" }; }
      else data = counts;
    }
    else if (url.pathname === "/api/logs/filters") data = { modules: ["audit"], operations: ["create"] };
    else if (url.pathname === "/api/logs") data = { logs: [{
      id: 1, level: "info", message: "Fictional fixture event", module: "audit", operation: "create",
      timestamp: "2026-12-01T12:00:00Z", description: "Fictional log", meta: { fixture: true },
    }], pagination: { page: 1, total: 1, limit: 50, totalPages: 1 } };
    else if (url.pathname === "/api/helps/lookup") data = findSystemHelpsForPath(url.searchParams.get("path")!);
    else if (url.pathname === "/api/helps") data = getAllSystemHelps();
    else { errors.push(`Unexpected fixture API ${url.pathname}`); data = {}; }
    await request.respond({ status, contentType: "application/json", body: JSON.stringify(data) });
  });
  const go = async (route: string) => page.goto(`http://127.0.0.1:5197${route}`, { waitUntil: "domcontentloaded" });
  await page.setViewport({ width: 1280, height: 1000 });
  await go("/config/logs");
  await page.waitForSelector('[data-testid="button-view-1"]');
  assert.equal(countReads, 0);
  await page.click('[data-testid="button-view-1"]');
  await page.waitForSelector('[data-testid="dialog-log-detail"]');
  assert.match(await page.$eval('[data-testid="dialog-log-detail"]', el => el.textContent!), /Fictional fixture event/);
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="dialog-log-detail"]', { hidden: true });
  await page.waitForFunction(() => document.body.style.pointerEvents !== "none");
  await page.click('[data-testid="tab-system-logs-retention"]');
  await page.waitForSelector('[data-testid="select-retention-0"]').catch(async error => {
    console.error("Fixture state", page.url(), await page.$eval("body", el => el.textContent), errors, countReads);
    throw error;
  });
  assert.equal(countReads, 1);
  assert.match(await page.$eval("body", el => el.textContent!), /Unspecified/);
  assert.match(await page.$eval("body", el => el.textContent!), /Empty string/);
  assert.match(await page.$eval("body", el => el.textContent!), /zero/);
  await page.click('[data-testid="select-retention-0"]');
  await page.waitForSelector('[role="option"]');
  await page.$$eval('[role="option"]', nodes => (nodes.find(node => node.textContent === "Keep for days") as HTMLElement).click());
  await page.type('[data-testid="input-retention-days-0"]', "7");
  counts = counts.map(row => ({ ...row, count: row.count + 1 }));
  await page.click('[data-testid="button-refresh-counts"]');
  await page.waitForFunction(() => !(document.querySelector('[data-testid="button-refresh-counts"]') as HTMLButtonElement).disabled);
  assert.equal(await page.$eval('[data-testid="input-retention-days-0"]', el => (el as HTMLInputElement).value), "7");
  failSave = true;
  await page.click('[data-testid="button-save-retention"]');
  await page.waitForFunction(() => document.body.textContent?.includes("Fixture save failed"));
  assert.equal(await page.$eval('[data-testid="input-retention-days-0"]', el => (el as HTMLInputElement).value), "7");
  failSave = false;
  await page.click('[data-testid="button-save-retention"]');
  await page.waitForFunction(() => document.body.textContent?.includes("Retention saved."));
  assert.equal(writes, 2);
  assert.equal(policy.rules.find(rule => rule.module === "audit")?.retentionDays, 7);
  await page.reload({ waitUntil: "networkidle0" });
  assert.equal(await page.$eval('[data-testid="input-retention-days-0"]', el => (el as HTMLInputElement).value), "7");
  await page.screenshot({ path: `${directory}/retention-desktop.jpg`, type: "jpeg", quality: 70, fullPage: true });
  await page.click('[data-testid="button-help-more-system:system-log-retention"]');
  await page.waitForSelector('[data-testid="text-help-details"]');
  const help = await page.$eval('[data-testid="text-help-details"]', el => el.textContent!);
  for (const pattern of [/Keep always/, /irreversible/, /3 AM/, /test/, /500/]) assert.match(help, pattern);
  await page.screenshot({ path: `${directory}/help-dialog.jpg`, type: "jpeg", quality: 70 });
  await page.keyboard.press("Escape");
  await page.setViewport({ width: 390, height: 1000 });
  await page.screenshot({ path: `${directory}/retention-mobile.jpg`, type: "jpeg", quality: 70, fullPage: true });
  assert.ok(await page.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  await go("/config/helps");
  await page.waitForSelector('[data-testid="row-help-system:system-log-retention"]');
  assert.equal(await page.$eval('[data-testid="badge-help-system-system:system-log-retention"]', el => el.textContent), "System");
  assert.equal(await page.$eval('[data-testid="text-help-builtin-system:system-log-retention"]', el => el.textContent), "Built-in");
  for (const route of ["/config/logs-other", "/config/logs/retention/extra", "/config/system-status"]) {
    await go(route);
    assert.equal(await page.$('[data-testid="help-summary-system:system-log-retention"]'), null);
  }
  assert.deepEqual(errors, []);
  console.log("PASS: authenticated fixture, default Logs tab without count requests, entry details, Retention navigation, zero/null/empty categories, edits across count refresh, failed/successful save, reload, desktop/mobile, help listing/dialog and near misses.");
} finally {
  await browser?.close();
  await server.close();
}
