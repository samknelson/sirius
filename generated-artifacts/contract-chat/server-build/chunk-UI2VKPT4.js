import {
  init_credential_redaction,
  redactCredentialText
} from "./chunk-K4XVPEYB.js";
import {
  init_registry,
  registerWcVendorPlugin
} from "./chunk-7SWS3PPZ.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_env_registry,
  registerEnvironmentVariables
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/wc-vendors/plugins/btu-cardcheck.ts
import { randomUUID } from "node:crypto";
import puppeteer from "puppeteer-core";
import { PDFDocument } from "pdf-lib";
function connectionSettings(ctx) {
  const data = ctx.config.data && typeof ctx.config.data === "object" ? ctx.config.data : {};
  const siteUrl = typeof data.siteUrl === "string" ? data.siteUrl.trim() : "";
  const username = typeof data.username === "string" ? data.username.trim() : "";
  const chromiumPath = typeof data.chromiumPath === "string" ? data.chromiumPath.trim() : "";
  if (!siteUrl || !username || !chromiumPath) {
    throw new Error(
      "The BTU card-check connection requires Site URL, Username, and Chromium Path."
    );
  }
  return { siteUrl: siteUrl.replace(/\/+$/, ""), username, chromiumPath };
}
function safeError(error, scrub) {
  return new Error(scrub(error instanceof Error ? error.message : String(error)));
}
async function fetchSameOrigin(initialUrl, allowedOrigin, cookieHeader) {
  let target = initialUrl;
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (target.protocol !== "https:" || target.origin !== allowedOrigin) {
      throw new Error("BTU attachment URL is outside the configured site.");
    }
    const response = await fetch(target, {
      headers: { Cookie: cookieHeader },
      redirect: "manual"
    });
    if (response.status < 300 || response.status >= 400) return response;
    const location = response.headers.get("location");
    if (!location) throw new Error("BTU attachment redirect has no location.");
    target = new URL(location, target);
  }
  throw new Error("BTU attachment redirected too many times.");
}
function closeBtuCardcheckSession(sessionId) {
  return runtime.close(sessionId);
}
var BTU_CARDCHECK_PLUGIN_ID, LEGACY_BTU_SITE_URL, LEGACY_BTU_CHROMIUM_PATH, SESSION_TTL_MS, BtuCardcheckRuntime, runtime;
var init_btu_cardcheck = __esm({
  "server/plugins/wc-vendors/plugins/btu-cardcheck.ts"() {
    "use strict";
    init_env_registry();
    init_logger();
    init_registry();
    init_credential_redaction();
    BTU_CARDCHECK_PLUGIN_ID = "sitespecific-btu-cardcheck";
    LEGACY_BTU_SITE_URL = "https://sirius-btu.activistcentral.net";
    LEGACY_BTU_CHROMIUM_PATH = "/nix/store/qa9cnw4v5xkxyip6mb9kxqfq1z4x2dx1-chromium-138.0.7204.100/bin/chromium";
    registerEnvironmentVariables([
      {
        name: "BTU_SCRAPER_USERNAME",
        description: "Legacy login username for the BTU card-check scraper.",
        secret: false,
        category: "sitespecific.btu",
        changeTakesEffect: "immediate"
      },
      {
        name: "BTU_SCRAPER_PASSWORD",
        description: "Login password for the BTU card-check scraper.",
        secret: true,
        category: "sitespecific.btu",
        changeTakesEffect: "immediate"
      }
    ]);
    SESSION_TTL_MS = 15 * 60 * 1e3;
    BtuCardcheckRuntime = class {
      constructor() {
        this.sessions = /* @__PURE__ */ new Map();
      }
      armExpiry(sessionId, session) {
        const timer = setTimeout(() => {
          void this.close(sessionId);
        }, SESSION_TTL_MS);
        timer.unref();
        return { ...session, timer };
      }
      refreshExpiry(sessionId, session) {
        clearTimeout(session.timer);
        session.timer = setTimeout(() => {
          void this.close(sessionId);
        }, SESSION_TTL_MS);
        session.timer.unref();
      }
      async login(ctx, browser) {
        const settings = connectionSettings(ctx);
        const scrub = (text) => redactCredentialText(
          redactCredentialText(text, ctx.credential.value),
          settings.username
        );
        try {
          const page = await browser.newPage();
          await page.goto(new URL("/user/login", settings.siteUrl).toString(), {
            waitUntil: "networkidle2",
            timeout: 6e4
          });
          const hasLoginForm = await page.evaluate(
            () => Boolean(document.querySelector("#edit-name"))
          );
          if (!hasLoginForm) {
            throw new Error(`Login form not found. Page title: ${scrub(await page.title())}`);
          }
          await page.type("#edit-name", settings.username);
          await page.type("#edit-pass", ctx.credential.value);
          await Promise.all([
            page.waitForNavigation({ waitUntil: "networkidle2", timeout: 6e4 }),
            page.click("#edit-submit")
          ]);
          const loginError = await page.evaluate(() => {
            const element = document.querySelector(".messages.error, .error-message");
            return element?.textContent?.trim() || null;
          });
          if (loginError) throw new Error(`Login failed: ${scrub(loginError)}`);
          const sessionId = randomUUID();
          this.sessions.set(
            sessionId,
            this.armExpiry(sessionId, {
              browser,
              page,
              configId: ctx.config.id,
              settings,
              scrub
            })
          );
          return { sessionId };
        } catch (error) {
          await browser.close().catch(() => {
          });
          throw safeError(error, scrub);
        }
      }
      async fetchCardcheck(ctx, args) {
        const session = this.sessions.get(args.sessionId);
        if (!session) throw new Error("The BTU scrape session is unavailable or expired.");
        if (session.configId !== ctx.config.id) {
          throw new Error("The BTU scrape session belongs to a different connection.");
        }
        this.refreshExpiry(args.sessionId, session);
        try {
          const pageUrl = new URL(
            `/node/${encodeURIComponent(args.nid)}/sirius_log_cardcheck`,
            session.settings.siteUrl
          );
          await session.page.goto(pageUrl.toString(), {
            waitUntil: "networkidle2",
            timeout: 6e4
          });
          await new Promise((resolve) => setTimeout(resolve, 500));
          const pageTitle = (await session.page.title()).toLowerCase();
          if (pageTitle.includes("access denied")) {
            throw new Error(`Access denied for NID ${args.nid}`);
          }
          if (pageTitle.includes("not found") || pageTitle.includes("page not found")) {
            throw new Error(`Page not found for NID ${args.nid}`);
          }
          const pagePdf = await session.page.pdf({
            format: "Letter",
            printBackground: true
          });
          const attachedPdfUrls = await session.page.evaluate(
            () => Array.from(document.querySelectorAll("a[href]")).map((element) => element.href).filter((href) => href.toLowerCase().endsWith(".pdf"))
          );
          const cookies = await session.page.cookies();
          const cookieHeader = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
          let combinedBytes;
          try {
            const combined = await PDFDocument.create();
            const renderedPage = await PDFDocument.load(pagePdf);
            for (const page of await combined.copyPages(
              renderedPage,
              renderedPage.getPageIndices()
            )) {
              combined.addPage(page);
            }
            for (const pdfUrl of attachedPdfUrls) {
              try {
                const target = new URL(pdfUrl);
                const allowedOrigin = new URL(session.settings.siteUrl).origin;
                const response = await fetchSameOrigin(
                  target,
                  allowedOrigin,
                  cookieHeader
                );
                if (!response.ok) continue;
                const bytes = Buffer.from(await response.arrayBuffer());
                if (bytes.length < 100) continue;
                const attachment = await PDFDocument.load(bytes, { ignoreEncryption: true });
                for (const page of await combined.copyPages(
                  attachment,
                  attachment.getPageIndices()
                )) {
                  combined.addPage(page);
                }
              } catch {
                logger.warn("BTU card-check attachment could not be downloaded or parsed", {
                  service: "btu-cardcheck",
                  nid: args.nid
                });
              }
            }
            combinedBytes = await combined.save();
          } catch {
            logger.warn("BTU card-check attachments could not be combined; using page PDF", {
              service: "btu-cardcheck",
              nid: args.nid
            });
            combinedBytes = new Uint8Array(pagePdf);
          }
          return { pdfBase64: Buffer.from(combinedBytes).toString("base64") };
        } catch (error) {
          throw safeError(error, session.scrub);
        }
      }
      async close(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session) return;
        this.sessions.delete(sessionId);
        clearTimeout(session.timer);
        await session.browser.close().catch(() => {
        });
      }
      activeSessionCount() {
        return this.sessions.size;
      }
    };
    runtime = new BtuCardcheckRuntime();
    registerWcVendorPlugin({
      id: BTU_CARDCHECK_PLUGIN_ID,
      name: "BTU Card Check",
      description: "Authenticated browser access to BTU card-check signature pages.",
      requiredComponent: "sitespecific.btu",
      service: "BTU",
      credential: {
        secretName: "required",
        setupGuidance: "Name the secret containing the BTU card-check login password.",
        setupExample: "BTU_SCRAPER_PASSWORD"
      },
      configFields: [
        { name: "siteUrl", label: "Site URL", type: "string", required: true },
        { name: "username", label: "Username", type: "string", required: true },
        { name: "chromiumPath", label: "Chromium Path", type: "string", required: true }
      ],
      validateConfig: (data) => {
        try {
          const url = new URL(String(data.siteUrl ?? ""));
          if (url.protocol !== "https:") throw new Error("not HTTPS");
        } catch {
          return { valid: false, errors: ["Site URL must be a valid HTTPS URL."] };
        }
        return { valid: true };
      },
      operations: {
        "service.test-connection": {
          description: "test the BTU card-check connection",
          needsWritableDatabase: false,
          manualRun: {
            argsSchema: { type: "object", properties: {}, additionalProperties: false },
            effect: "read"
          },
          run: async () => ({
            status: "unsupported",
            error: { message: "BTU card-check has no safe non-destructive connection probe." }
          })
        },
        "sitespecific.btu.cardcheck.login": {
          description: "sign in to the BTU site",
          needsWritableDatabase: true,
          cache: { mode: "uncached" },
          run: async (ctx) => {
            const { chromiumPath } = connectionSettings(ctx);
            const browser = await puppeteer.launch({
              headless: true,
              executablePath: chromiumPath,
              args: [
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage"
              ]
            });
            return runtime.login(ctx, browser);
          }
        },
        "sitespecific.btu.cardcheck.fetch": {
          description: "fetch a card check page from the BTU site",
          needsWritableDatabase: true,
          cache: { mode: "uncached" },
          run: (ctx, args) => runtime.fetchCardcheck(ctx, args)
        }
      }
    });
  }
});

export {
  BTU_CARDCHECK_PLUGIN_ID,
  LEGACY_BTU_SITE_URL,
  LEGACY_BTU_CHROMIUM_PATH,
  closeBtuCardcheckSession,
  init_btu_cardcheck
};
