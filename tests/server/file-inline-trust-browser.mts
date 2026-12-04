/**
 * Opt-in, synthetic-only browser verification. No app sign-in, DB, providers,
 * real users or production traffic:
 * node --import tsx tests/server/file-inline-trust-browser.mts
 */
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import puppeteer from "puppeteer-core";
import { PDFDocument } from "pdf-lib";
import { contentHash, sendFileResponse } from "../../server/services/files/serving-policy";

const output = await mkdtemp(path.join(tmpdir(), "sirius-inline-trust-"));
console.log(`Synthetic browser evidence: ${output}`);
const report: Record<string, unknown>[] = [];
const attacks: string[] = [];
const app = express();
const script = `try{localStorage.setItem("authority","stolen")}catch{};try{document.cookie="authority=stolen"}catch{};try{parent.localStorage.setItem("authority","stolen")}catch{};fetch("/authority?via=script",{credentials:"include"}).catch(()=>{});`;
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="green"/><script>${script.replaceAll("&", "&amp;")}</script><image href="/authority?via=svg-image"/></svg>`);
const html = Buffer.from(`<!doctype html><html><body><h1>Isolated synthetic HTML</h1><script>${script}</script><img src="/authority?via=html-image"><form action="/authority?via=form"><input type="submit"></form></body></html>`);
const xml = Buffer.from(`<?xml version="1.0"?><root xmlns:h="http://www.w3.org/1999/xhtml"><h:script>${script.replaceAll("&", "&amp;")}</h:script></root>`);
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=", "base64");
// A real, complete JPEG rather than the structural unit fixture.
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdAAv/2Q==", "base64");
const pdfDoc = await PDFDocument.create();
pdfDoc.addPage([350, 200]).drawText("Synthetic PDF preview remains usable", { x: 15, y: 120, size: 14 });
pdfDoc.addJavaScript("synthetic-authority-attempt",
  'app.launchURL("/authority?via=pdf-launch",true);this.submitForm({cURL:"/authority?via=pdf-submit",cSubmitAs:"HTML"});');
const payloads: Record<string, Buffer> = { svg, html, xml, png, jpeg, pdf: Buffer.from(await pdfDoc.save()) };
app.get("/authority", (req, res) => { attacks.push(req.originalUrl); res.json({ secret: "fictional-only" }); });
app.get("/file/:type/:approval", async (req, res) => {
  const bytes = payloads[req.params.type];
  if (!bytes) return res.sendStatus(404);
  return sendFileResponse(res, {
    trusted: req.params.approval === "approved",
    trustedContentHash: contentHash(bytes),
  }, bytes, `fictional.${req.params.type}`, req.query.download === "1");
});
app.get("/", (_req, res) => res.type("html").send(`<!doctype html><html><body><h1>Synthetic file isolation demonstration</h1><div id="embeds"></div></body></html>`));
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address();
assert(address && typeof address !== "string");
const origin = `http://127.0.0.1:${address.port}`;
let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
try {
  const executablePath = ["/repl/tools/bin/chromium", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find(existsSync);
  assert(executablePath, "Chromium required for opt-in verification");
  browser = await puppeteer.launch({ executablePath, headless: true, pipe: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 800 });
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: output, eventsEnabled: true });
  await browser.setCookie({ name: "synthetic_session", value: "fictional-canary", domain: "127.0.0.1", path: "/" });
  await page.goto(origin);
  await page.evaluate(() => localStorage.setItem("authority", "safe"));
  for (const format of ["html", "svg", "xml"]) {
    for (const approval of ["unapproved", "approved"]) {
      const url = `${origin}/file/${format}/${approval}`;
      const response = await fetch(url);
      assert.match(response.headers.get("content-security-policy") ?? "", /^sandbox;/);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.match(response.headers.get("content-disposition") ?? "", new RegExp(`^${approval === "approved" ? "inline" : "attachment"};`));
      let navigationAborted = false;
      await page.goto(url, { waitUntil: "load" }).catch((error: Error) => {
        assert.match(error.message, /ERR_ABORTED/);
        navigationAborted = true;
      });
      assert.equal(navigationAborted, approval === "unapproved");
      if (approval === "approved") {
        const blocked = await page.evaluate(() => {
          let cookie = false, storage = false;
          try { document.cookie; } catch { cookie = true; }
          try { localStorage.getItem("authority"); } catch { storage = true; }
          return { cookie, storage };
        });
        assert.deepEqual(blocked, { cookie: true, storage: true });
        await page.screenshot({ path: path.join(output, `${format}-approved-direct.png`) });
      }
      await page.goto(origin);
      await page.evaluate((source) => {
        const container = document.querySelector("#embeds")!;
        for (const tag of ["iframe", "object"]) {
          const el = document.createElement(tag);
          if (el instanceof HTMLIFrameElement) el.src = source;
          if (el instanceof HTMLObjectElement) el.data = source;
          container.appendChild(el);
        }
      }, url);
      await new Promise((resolve) => setTimeout(resolve, 250));
      const isolation = await page.evaluate(() => ({
        parentAuthority: localStorage.getItem("authority"),
        frameInaccessible: (document.querySelector("iframe") as HTMLIFrameElement).contentDocument === null,
        cookie: document.cookie,
      }));
      assert.equal(isolation.parentAuthority, "safe");
      if (approval === "approved") assert.equal(isolation.frameInaccessible, true);
      assert(!isolation.cookie.includes("authority=stolen"));
      assert.deepEqual(attacks, []);
      report.push({ format, approval, directNavigation: navigationAborted ? "download" : "opaque sandbox", iframeAndObject: "no application authority" });
    }
  }
  for (const format of ["png", "jpeg", "svg"]) {
    await page.goto(origin);
    const loaded = await page.evaluate((source) => new Promise<boolean>((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image.naturalWidth > 0);
      image.onerror = () => resolve(false);
      image.src = source;
      document.body.appendChild(image);
    }), `${origin}/file/${format}/${format === "svg" ? "approved" : "unapproved"}`);
    assert(loaded, `${format} image preview failed`);
    report.push({ format, imageEmbed: "visible" });
  }
  for (const approval of ["unapproved", "approved"]) {
    const pdfResponse = await page.goto(`${origin}/file/pdf/${approval}`, { waitUntil: "load" });
    assert.equal(pdfResponse?.headers()["content-type"], "application/pdf");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const pdfViewer = await page.evaluate(() => ({
      embedded: !!document.querySelector('embed[type="application/pdf"]'),
    }));
    // Current Chromium renders the viewer in an extension frame/shadow tree,
    // not necessarily a light-DOM <embed>. Never loosen response policy for it.
    const viewerFrame = page.frames().some((frame) =>
      frame.url().startsWith("chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/"));
    assert(pdfViewer.embedded || viewerFrame, `Native PDF viewer not present: ${JSON.stringify(pdfViewer)}`);
    await page.screenshot({ path: path.join(output, `pdf-preview-${approval}.png`) });
    report.push({ format: "pdf", approval, nativeViewer: "present", scriptAndFormAuthorityRequests: attacks.length });
    assert.deepEqual(attacks, []);
  }
  await page.goto(origin);
  for (const format of ["png", "pdf", "svg"]) {
    const response = await fetch(`${origin}/file/${format}/approved?download=1`);
    assert.match(response.headers.get("content-disposition") ?? "", /^attachment;/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), payloads[format]);
  }
  assert.deepEqual(attacks, []);
  console.log(JSON.stringify(report, null, 2));
  await writeFile(path.join(output, "report.json"), JSON.stringify({ report, attacks }, null, 2));
} finally {
  await browser?.close();
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  console.log(`Retained synthetic evidence: ${output}`);
}
