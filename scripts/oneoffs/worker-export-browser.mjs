// Run with node --import tsx scripts/oneoffs/worker-export-browser.mjs.
// Intercepts synthetic API data only; never changes app auth or DB records.
import assert from "node:assert/strict";
import path from "node:path";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import puppeteer from "puppeteer-core";
import { getWorkerExportSets } from "../../shared/worker-export.ts";
import { getSystemHelp } from "../../server/help/system/index.ts";

const root = process.cwd();
const server = await createServer({
  configFile: false, root, plugins: [react(), {
    name: "export-fixture", configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.split("?")[0] === "/workers") req.url = "/scripts/oneoffs/worker-export-browser.html";
        next();
      });
    },
  }],
  resolve: { alias: { "@": path.join(root, "client/src"), "@shared": path.join(root, "shared") } },
  server: { host: "127.0.0.1", port: 5197, strictPort: true, hmr: false, watch: { ignored: ["**/.local/**", "**/.git/**"] } },
});
let browser;
const origin = "http://127.0.0.1:5197";
const downloads = [], listRequests = [], errors = [];
let failMetadata = false, failDownload = false;
try {
  await server.listen();
  browser = await puppeteer.launch({ executablePath: "/repl/tools/bin/chromium", pipe: true,
    headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", error => { errors.push(error.message); console.error("Browser:", error.message); });
  await page.setViewport({ width: 1280, height: 950 });
  await page.setRequestInterception(true);
  page.on("request", async request => {
    const url = new URL(request.url());
    if (url.origin !== origin) return request.abort();
    if (!url.pathname.startsWith("/api/")) return request.continue();
    const p = url.pathname;
    let body = [], status = 200, contentType = "application/json";
    if (p === "/api/auth/user") body = { user: { id: "fixture", isActive: true }, permissions: ["staff", "workers.ssn"], components: [] };
    else if (p === "/api/workers/export-sets") {
      status = failMetadata ? 500 : 200;
      body = failMetadata ? { message: "Synthetic metadata failure" } : getWorkerExportSets([], [{ id: "hidden", name: "Hidden ID" }]);
    } else if (p === "/api/workers/export") {
      downloads.push({ url: request.url(), method: request.method(), body: request.postData() });
      status = failDownload ? 500 : 200;
      contentType = failDownload ? "application/json" : "text/csv";
      body = failDownload ? JSON.stringify({ message: "Synthetic download failure" }) : "Display Name,Sirius ID\nFictional Worker,F1\n";
    } else if (p.includes("/with-details/")) {
      listRequests.push({ url: request.url(), body: request.postData() });
      body = { data: [{ id: "w1", contact_name: "Fictional Worker", given: "Fictional", family: "Worker",
        sirius_id: "F1", contact_id: "c1", denorm_employer_ids: [], benefits: [] }], total: 501, page: 1, pageSize: 50, totalPages: 11 };
    } else if (p === "/api/helps/lookup") body = [getSystemHelp("system:worker-directory")];
    else if (p.startsWith("/api/access/policies/")) body = { access: { granted: true } };
    else if (p === "/api/components/config") body = [];
    else if (p === "/api/terminology") body = {};
    else if (p === "/api/workers/list-settings") body = {};
    else if (p === "/api/workers/election-policies" || p === "/api/workers/latest-dues" || p === "/api/workers/cardcheck-authorizations") body = {};
    await request.respond({ status, contentType, body: contentType === "text/csv" || p === "/api/workers/export" ? body : JSON.stringify(body) });
  });
  const click = selector => page.click(`[data-testid="${selector}"]`);
  const close = async () => {
    await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === "Close" || b.textContent === "Cancel")?.click());
    await page.waitForSelector('[role="dialog"]', { hidden: true });
  };
  const open = async () => {
    await click("button-export-csv");
    await page.waitForSelector('[data-testid="button-confirm-export"]:not([disabled])');
  };
  await page.goto(`${origin}/workers`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForSelector('[data-testid="button-export-csv"]');
  // Help content is the actual sanitized registry output, not rewritten fixture HTML.
  await page.waitForSelector('[data-testid="container-help-display"] button');
  await page.click('[data-testid="container-help-display"] button');
  await page.waitForSelector('[role="dialog"]');
  assert.match(await page.$eval('[role="dialog"]', el => el.textContent), /Not Opted In/);
  await close();
  await page.type('[data-testid="input-search-name-id"]', "Applied");
  await click("button-apply-search");
  await page.waitForFunction(() => document.querySelector('[data-testid="input-search-name-id"]')?.value === "Applied");
  await page.type('[data-testid="input-search-name-id"]', " draft");
  await open();
  assert.equal(await page.$eval('#worker-export-sensitive', el => el.getAttribute("data-state")), "unchecked");
  assert.equal(await page.$eval('#worker-export-identity', el => el.disabled), true);
  await click("checkbox-export-sensitive");
  await click("button-confirm-export");
  await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.textContent.includes("Download complete"));
  assert.equal(new URL(downloads.at(-1).url).searchParams.get("nameIdSearch"), "Applied");
  assert.ok(new URL(downloads.at(-1).url).searchParams.getAll("groups").includes("sensitive"));
  assert.equal(new URL(downloads.at(-1).url).searchParams.has("page"), false);
  await close();
  await open();
  assert.equal(await page.$eval('#worker-export-sensitive', el => el.getAttribute("data-state")), "unchecked");
  failDownload = true;
  await click("button-confirm-export");
  await page.waitForSelector('[role="dialog"] [role="alert"]');
  failDownload = false;
  await click("button-confirm-export");
  await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.textContent.includes("Download complete"));
  await close();
  await page.type('[data-testid="input-search-ssn"]', "6789");
  await click("button-apply-search");
  await page.waitForFunction(() => document.querySelector('[data-testid="input-search-ssn"]')?.value === "6789");
  await open();
  assert.equal(await page.$eval('#worker-export-sensitive', el => el.disabled), true);
  assert.match(await page.$eval('[role="dialog"]', el => el.textContent), /SSN search is applied/);
  await click("button-confirm-export");
  await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.textContent.includes("Download complete"));
  assert.equal(downloads.at(-1).method, "POST");
  assert.equal(JSON.parse(downloads.at(-1).body).ssn, "6789");
  assert.ok(!downloads.at(-1).url.includes("6789"));
  await close();
  failMetadata = true;
  await click("button-export-csv");
  await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.textContent.includes("Could not load export sets"));
  failMetadata = false;
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === "Retry")?.click());
  await page.waitForSelector('[data-testid="button-confirm-export"]:not([disabled])');
  await page.setViewport({ width: 390, height: 844 });
  await page.addStyleTag({ content: "*,*::before,*::after { animation: none !important; transition: none !important; }" });
  await page.screenshot({ path: "/tmp/worker-export-dialog-mobile.png" });
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(JSON.stringify({ outcome: "passed", downloads: downloads.length, listRequests: listRequests.length,
    checks: ["applied filters", "sensitive reset", "SSN body-only", "retry errors", "required identity", "sanitized Help dialog", "mobile dialog"] }));
} finally {
  await browser?.close();
  await server.close();
}
