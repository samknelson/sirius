// Standalone local fixture lifecycle probe: no app, login, vendors or DB URLs.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import puppeteer from "puppeteer-core";

const timings = {};
async function measure(name, fn) {
  const start = performance.now();
  try { return await fn(); }
  finally { timings[name] = performance.now() - start; }
}
const root = mkdtempSync(path.join(tmpdir(), "sirius-fixture-probe-"));
let started = false;
let browser;
try {
  await measure("postgresInitdbMs", () => execFileSync("initdb",
    ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" }));
  await measure("postgresStartMs", () => execFileSync("pg_ctl",
    ["-D", `${root}/data`, "-l", `${root}/log`, "-o", `-k ${root} -h ''`, "-w", "start"],
    { stdio: "ignore" }));
  started = true;
  await measure("postgresConnectDdlQueryMs", () => execFileSync("psql",
    ["-h", root, "-U", "postgres", "-d", "postgres", "-c",
      "CREATE SCHEMA audit_probe; CREATE TABLE audit_probe.example(id int); SELECT 1;"],
    { stdio: "ignore" }));
  browser = await measure("chromiumPipeLaunchMs", () => puppeteer.launch({
    executablePath: "/repl/tools/bin/chromium", headless: true, pipe: true, timeout: 30000,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking",
      "--disable-component-update", "--host-resolver-rules=MAP * ~NOTFOUND"],
  }));
  await measure("chromiumLocalPageMs", async () => {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", req => req.abort());
    await page.setContent("<!doctype html><title>Local fixture probe</title><p>Local only</p>");
  });
} finally {
  if (browser) await measure("chromiumCloseMs", () => browser.close());
  if (started) await measure("postgresStopMs", () => execFileSync("pg_ctl",
    ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" }));
  await measure("postgresRemoveMs", () => rmSync(root, { recursive: true, force: true }));
  writeFileSync(process.argv[2], JSON.stringify({
    kind: "fixture-only-microbenchmark", timings,
    caveat: "One local lifecycle; not full schema or Vite/browser-suite startup; psql includes CLI overhead",
  }, null, 2) + "\n");
}
