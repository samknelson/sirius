import assert from "node:assert/strict";
import { participantFixtures, transactionFixtures, narrative } from "./ledger-data.ts";
import { verifyMaskScenarios } from "./browser-helpers.mjs";

export function registerLedgerFixture(app) {
  const requests = [];
  app.get("/api/auth/user", (_req, res) => res.json({
    user: { id: "fixture-admin", email: null, firstName: "Fixture", lastName: "User", isActive: true },
    permissions: ["staff", "admin"], components: [],
    masquerade: { isMasquerading: false },
    timezone: { systemTimeZone: "UTC", userTimeZone: null, allowUserTimezones: false },
  }));
  app.get("/api/ledger/accounts/account-fixture", (_req, res) => res.json({ id: "account-fixture", name: "Fictional Account" }));
  app.get("/api/ledger/accounts/account-fixture/participants", (req, res) => {
    requests.push(req.originalUrl);
    res.json({ data: participantFixtures, total: 30 });
  });
  app.get("/api/ledger/accounts/account-fixture/transactions", (req, res) => {
    requests.push(req.originalUrl);
    res.json({ data: transactionFixtures, total: 100, entityTypes: ["worker", "employer", "trust_provider"] });
  });
  app.get("/api/entity-files", (_req, res) => res.json({ files: [] }));
  app.get("/api/variables/by-name/:name", (_req, res) => res.json(""));
  app.get("/api/options/:name", (_req, res) => res.json([]));
  app.get("/api/trust-benefits", (_req, res) => res.json([]));
  app.get("/api/plugins/:kind", (_req, res) => res.json([]));
  return requests;
}

export async function verifyLedgerScreens({ page, fixture, toggle, until, requests }) {
  const masked = "M***** L********";
  const person = mode => mode ? masked : "Morgan Lancaster";
  const check = async (selector, expected) => until(page, `[data-testid="${selector}"]`, expected);
  const closeDetails = async () => {
    await page.click('[data-testid="modal-button-close"]');
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]') &&
      getComputedStyle(document.body).pointerEvents !== "none");
  };
  const ledgerCheck = async (mode, kind) => {
    for (const [id, expected] of [["worker", person(mode)], ["employer", "Fictional Employer"], ["provider", "Fictional Provider"],
      ["missing", "—"], ["empty", "—"], ["placeholder", "Unknown worker"]]) await check(`cell-entity-name-${id}`, expected);
    if (kind === "transactions") {
      await check("cell-memo-worker", narrative);
      await page.click('[data-testid="button-view-transaction-worker"]');
      await check("modal-transaction-entity-name", person(mode));
      await check("modal-transaction-memo", narrative);
      await closeDetails();
    }
  };
  const scenarios = [
    ["/ledger/accounts/account-fixture/participants", mode => ledgerCheck(mode, "participants")],
    ["/ledger/accounts/account-fixture/transactions", mode => ledgerCheck(mode, "transactions")],
    ["/shared-transactions", mode => ledgerCheck(mode, "transactions")],
  ];
  await verifyMaskScenarios({ page, fixture, scenarios });
  // Open dialog remains reactive without closing/reopening the selected record.
  await page.click('[data-testid="button-view-transaction-worker"]');
  await check("modal-transaction-entity-name", masked);
  await page.evaluate(() => {
    window.confirm = () => true;
    document.querySelector('[data-testid="button-mask-mode"]').click();
  });
  await check("modal-transaction-entity-name", "Morgan Lancaster");
  await check("modal-transaction-memo", narrative);
  await page.evaluate(() => document.querySelector('[data-testid="button-mask-mode"]').click());
  await check("modal-transaction-entity-name", masked);
  await closeDetails();
  for (const id of ["employer", "provider", "missing", "empty", "placeholder"]) {
    await page.click(`[data-testid="button-view-transaction-${id}"]`);
    await check("modal-transaction-entity-name", transactionFixtures.find(row => row.id === id).entityName || "—");
    await closeDetails();
  }
  await page.click('[data-testid="button-sort-entity-name"]');
  const ids = await page.$$eval('[data-testid^="row-transaction-"]', rows => rows.map(row => row.getAttribute("data-testid").replace("row-transaction-", "")));
  assert.deepEqual(ids, [...transactionFixtures].sort((a, b) => (b.entityName || "").localeCompare(a.entityName || "")).map(row => row.id));
  // These names have the same masked display. Raw-name ordering must still win.
  assert.ok(ids.indexOf("worker-peer") < ids.indexOf("worker"));
  await page.click('[data-testid="button-toggle-filters"]');
  await Promise.all([
    page.waitForResponse(response => response.url().includes("entityName=Morgan+Lancaster")),
    page.type('[data-testid="input-filter-entity-name"]', "Morgan Lancaster"),
  ]);
  assert.ok(requests.some(url => url.includes("entityName=Morgan+Lancaster")));
  assert.deepEqual(await page.evaluate(async () => (await (await fetch("/api/ledger/accounts/account-fixture/transactions")).json()).data), transactionFixtures);
  await page.goto(`${fixture.origin}/ledger/accounts/account-fixture/participants`, { waitUntil: "networkidle0" });
  await check("cell-entity-name-worker", masked);
  await page.evaluate(() => {
    URL.createObjectURL = blob => { blob.text().then(csv => { window.fixtureCSV = csv; }); return "blob:fixture"; };
    // Capture only; avoid navigating to the fake download URL.
    HTMLAnchorElement.prototype.click = () => {};
  });
  await page.click('[data-testid="button-export-csv"]');
  await page.waitForFunction(() => window.fixtureCSV);
  const csv = await page.evaluate(() => window.fixtureCSV);
  assert.ok(csv.includes("Morgan Lancaster") && !csv.includes(masked));
  await Promise.all([
    page.waitForResponse(response => response.url().includes("offset=20")),
    page.click('[data-testid="button-next-page"]'),
  ]);
  await check("cell-entity-name-worker", masked);
  assert.ok(requests.some(url => url.includes("offset=20")));
  console.log("PASS canonical filters, sorting, pagination, raw responses, participant CSV and reactive open dialog.");
}
