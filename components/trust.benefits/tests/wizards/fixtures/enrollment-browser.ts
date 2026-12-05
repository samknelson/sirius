import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import puppeteer, { type Page } from "puppeteer-core";
import { expect } from "vitest";

export type EnrollmentBrowserContext = {
  page: Page; base: string; outputDir: string;
  sel: (id: string) => string; next: string; previous: string;
  active: (step: string) => Promise<unknown>; disabled: (selector: string) => Promise<boolean>;
  screenshotPath: (name: `${string}.png`) => `${string}.png`;
};

export async function withEnrollmentBrowser(
  fixture: { getOrigin: () => string; state: { release?: () => void } },
  run: (context: EnrollmentBrowserContext) => Promise<void>,
  options: { registryPath?: string; cacheName?: string } = {},
) {
  const outputDir = await mkdtemp(path.join(tmpdir(), "sirius-enrollment-browser-"));
  console.log(`Enrollment browser verification output: ${outputDir}`);
  const vite = await createServer({
    configFile: false, envFile: false, root: process.cwd(),
    cacheDir: path.resolve(`node_modules/.vite-enrollment-browser-${options.cacheName ?? "core"}`),
    plugins: [react(), {
      name: "enrollment-browser-fixture",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === "/fixture-start") {
            res.setHeader("Content-Type", "text/html");
            res.end("<!doctype html><title>Enrollment fixture sign-in</title>");
            return;
          }
          if (req.url?.startsWith("/wizards/") || req.url?.startsWith("/workers/")) {
            req.url = "/components/trust.benefits/tests/wizards/enrollment-browser.html";
          }
          next();
        });
      },
    }],
    resolve: { alias: [
      { find: "@/plugins/wizards/registry",
        replacement: path.resolve(options.registryPath ?? "components/trust.benefits/tests/wizards/enrollment-browser-registry.ts") },
      { find: "@", replacement: path.resolve("client/src") },
      { find: "@shared", replacement: path.resolve("shared") },
    ] },
    optimizeDeps: { entries: [path.resolve("components/trust.benefits/tests/wizards/enrollment-browser.html")], holdUntilCrawlEnd: false },
    server: { host: "127.0.0.1", port: 0, hmr: false, proxy: { "/api": fixture.getOrigin() },
      watch: { ignored: ["**/.local/**", "**/artifacts/**", "**/generated-artifacts/**", "**/scratch/**"] },
    },
  });
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
  let page: Page | undefined;
  try {
    await vite.listen();
    const base = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}`;
    const executablePath = ["/repl/tools/bin/chromium", "/usr/bin/chromium"].find(existsSync);
    expect(executablePath, "Chromium must be installed for browser verification").toBeTruthy();
    browser = await puppeteer.launch({ executablePath, headless: true, pipe: true, timeout: 60000,
      args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(String(error)));
    page.setDefaultNavigationTimeout(120000);
    await page.setViewport({ width: 1360, height: 1000 });
    await page.goto(`${base}/fixture-start`);
    expect(await page.evaluate(async () => (await fetch("/api/wizards/enrollment-fixture")).status)).toBe(401);
    await page.evaluate(async () => fetch("/api/fixture/login", { method: "POST" }));
    await page.goto(`${base}/wizards/enrollment-fixture`, { waitUntil: "domcontentloaded" });
    const sel = (id: string) => `[data-testid="${id}"]`;
    await run({
      page, base, outputDir, sel, next: sel("button-next-step"), previous: sel("button-previous-step"),
      active: step => page!.waitForFunction(
        value => document.querySelector('[data-testid="active-step"]')?.textContent === value, {}, step),
      disabled: selector => page!.$eval(selector, node => (node as HTMLButtonElement).disabled),
      screenshotPath: name => `${outputDir}/${name}`,
    });
    expect(errors).toEqual([]);
  } catch (error) {
    console.error("Enrollment browser verification failed:", error);
    await page?.screenshot({ path: `${outputDir}/failure.png` }).catch(() => undefined);
    console.error("Fixture page:", await page?.evaluate(() => document.body.innerText.slice(0, 2000)).catch(() => ""));
    throw error;
  } finally {
    fixture.state.release?.();
    await browser?.close();
    await Promise.race([vite.close(), new Promise(resolve => setTimeout(resolve, 3000))]);
  }
}
