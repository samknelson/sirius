// Runs during the opt-in image build and can be repeated without starting Sirius.
// No DB, vendor credentials, network pages, or output files are required.
import assert from "node:assert/strict";
import puppeteer, { PUPPETEER_REVISIONS } from "puppeteer-core";
import { PDFDocument } from "pdf-lib";

assert.notEqual(process.getuid(), 0, "PDF smoke check must run as a non-root user");
const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
assert.ok(executablePath, "PUPPETEER_EXECUTABLE_PATH must name the installed browser");

// Match the production BTU card-check launch and print options.
const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
});
try {
  const version = await browser.version();
  assert.equal(version.split("/").at(-1), PUPPETEER_REVISIONS.chrome,
    "Browser must match the locked Puppeteer revision");
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on("request", (request) => void request.abort());
  await page.setContent(`<!doctype html><html><head><title>Local card check</title>
    <style>body { font-family: Arial, sans-serif; } h1 { background: #ddd; }</style>
    </head><body><h1>Card-check PDF smoke fixture</h1>
    <p>Synthetic worker: Example Worker</p><p>No vendor or database was contacted.</p>
    </body></html>`, { waitUntil: "load" });
  const bytes = await page.pdf({ format: "Letter", printBackground: true });
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), "%PDF-");
  const rendered = await PDFDocument.load(bytes);
  assert.equal(rendered.getPageCount(), 1);
  assert.deepEqual(rendered.getPage(0).getSize(), { width: 612, height: 792 });
  // Exercise the same pdf-lib copy/save step used to combine card-check pages.
  const combined = await PDFDocument.create();
  for (const copied of await combined.copyPages(rendered, rendered.getPageIndices())) {
    combined.addPage(copied);
  }
  const merged = await combined.save();
  assert.equal((await PDFDocument.load(merged)).getPageCount(), 1);
  console.log(`PDF smoke passed: ${version}; uid=${process.getuid()}; ${merged.length} bytes; one Letter page`);
} finally {
  await browser.close();
}
