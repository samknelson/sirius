import assert from "node:assert/strict";
import { cobraFixture, caseFixtures, narrative } from "./case-data.ts";
import { until, verifyMaskScenarios } from "../../../../tests/privacy/browser-helpers.mjs";

export function registerCaseFixture(app) {
  const requests = [];
  const dpWorker = {
    workerId: "fictional-subscriber", workerName: "Morgan Lancaster",
    partnerWorkerId: "fictional-partner", partnerName: "Casey Rivera",
    electionId: "fictional-election", relationshipId: "fictional-relationship",
    coverageMonth: "2026-12", charge: "125.00", paidAmount: "100.00", balance: "25.00",
    status: "partially_paid", unavailableReason: null, billingWarning: null,
  };
  app.get("/api/sitespecific/bao/dp-report/workers", (req, res) => {
    requests.push(req.originalUrl);
    const rows = !req.query.status || req.query.status === dpWorker.status ? [dpWorker] : [];
    res.json({ asOfYmd: "2026-12-17", currentMonth: "2026-12", data: rows,
      total: rows.length, page: 1, pageSize: 25, totalPages: rows.length ? 1 : 0 });
  });
  app.get("/api/sitespecific/bao/dp-report/s1-duplicates", (_req, res) => res.json({
    configured: true,
    data: [{ workerId: "fictional-subscriber", workerName: "Morgan Lancaster",
      month: "2026-11", nativeCharge: "125.00", importedCharge: "125.00" }],
  }));
  app.get("/api/sitespecific/bao/cobra/cases", (_req, res) => res.json([
    cobraFixture, { ...cobraFixture, id: "missing", coveredPersonName: null, subscriberName: null },
  ]));
  app.get("/api/sitespecific/bao/cobra/cases/:id", (req, res) => res.json({
    ...cobraFixture, ...(req.params.id === "missing" ? { id: "missing", coveredPersonName: null, subscriberName: null } : {}),
  }));
  app.get("/api/sitespecific/bao/cases/assignees", (_req, res) => res.json({ users: [], selfId: "staff" }));
  app.get("/api/sitespecific/bao/cases", (req, res) => {
    requests.push(req.originalUrl);
    res.json({ items: caseFixtures, total: 30 });
  });
  app.get("/api/sitespecific/bao/cases/:id", (req, res) =>
    res.json(caseFixtures.find(row => row.id === req.params.id)));
  return { requests };
}

export async function verifyCaseScreens({ page, fixture }) {
  const person = mode => mode ? "M***** L********" : "Morgan Lancaster";
  const check = (id, expected) => until(page, `[data-testid="${id}"]`, expected);
  const listCheck = async mode => {
    for (const [id, expected] of [["worker", person(mode)], ["employer", "Fictional Employer"], ["provider", "Fictional Provider"],
      ["missing", "missing-original"], ["empty", ""], ["placeholder", "Unknown worker"]]) {
      await until(page, `[data-testid="row-bao-case-${id}"] .font-medium`, expected);
    }
    assert.equal(await page.$eval('[data-testid="row-bao-case-worker"]', el =>
      el.closest("a").getAttribute("href")), "/bao/cases/worker");
  };
  await verifyMaskScenarios({ page, fixture, scenarios: [
    ["/cobra/cases", async mode => {
      await check("text-case-covered-cobra-fixture", mode ? "C**** L********" : "Casey Lancaster");
      await check("text-case-subscriber-cobra-fixture", person(mode));
      await check("text-case-covered-missing", "—");
      await check("text-case-subscriber-missing", "—");
      assert.equal(await page.$eval('[data-testid="link-case-covered-cobra-cobra-fixture"]', el =>
        el.getAttribute("href")), "/workers/covered-worker/sitespecific/bao/cobra");
    }],
    ["/cobra/cases/cobra-fixture", async mode => {
      const title = `COBRA: ${mode ? "C**** L********" : "Casey Lancaster"}`;
      await check("text-cobra-case-title-cobra-fixture", title);
      await page.waitForFunction(title => document.title === `${title} | Sirius`, {}, title);
      await check("text-case-covered-person", mode ? "C**** L********" : "Casey Lancaster");
      await check("text-case-subscriber", person(mode));
      await check("text-case-relationship", "Child");
      await check("text-case-event", "Termination");
    }],
    ["/cobra/cases/missing", async () => {
      await check("text-cobra-case-title-missing", "COBRA Case missing");
      await check("text-case-covered-person", "—");
      await check("text-case-subscriber", "—");
    }],
    ["/bao/cases", listCheck],
    ["/shared-cases", listCheck],
    ...["worker", "employer", "provider", "missing", "empty"].map(id => [`/bao/cases/${id}`, async mode => {
      const row = caseFixtures.find(row => row.id === id);
      await check("text-page-title", `Case · ${id === "worker" ? person(mode) : row.entityName ?? row.entityId}`);
      assert.ok((await page.$eval("main", el => el.innerText)).includes(narrative), "Case notes/subjects stay unchanged");
    }]),
  ] });
}

export async function verifyDpWorkersScreen({ page, fixture, requests }) {
  const check = (id, expected) => until(page, `[data-testid="${id}"]`, expected);
  const person = (name, mode) => mode
    ? name === "Morgan Lancaster" ? "M***** L********" : "C**** R*****"
    : name;
  await verifyMaskScenarios({ page, fixture, scenarios: [
    ["/bao/dp/workers", async mode => {
      await page.waitForSelector('[data-testid="table-bao-dp-workers"]');
      const subscriber = await page.$eval(
        '[data-testid="row-bao-dp-worker-fictional-subscriber"] a',
        el => ({ text: el.textContent, href: el.getAttribute("href") }),
      );
      const partner = await page.$eval(
        '[data-testid="row-bao-dp-worker-fictional-subscriber"] td:nth-child(2) a',
        el => ({ text: el.textContent, href: el.getAttribute("href") }),
      );
      assert.deepEqual(subscriber, {
        text: person("Morgan Lancaster", mode),
        href: "/workers/fictional-subscriber/sitespecific/bao/dp",
      });
      assert.deepEqual(partner, {
        text: person("Casey Rivera", mode),
        href: "/workers/fictional-partner/sitespecific/bao/dp",
      });
      const duplicate = await page.$eval(
        '[data-testid="row-bao-dp-s1-duplicate-fictional-subscriber-2026-11"] a',
        el => ({ text: el.textContent, href: el.getAttribute("href") }),
      );
      assert.deepEqual(duplicate, {
        text: person("Morgan Lancaster", mode),
        href: "/workers/fictional-subscriber/sitespecific/bao/dp",
      });
      const reportRow = await page.$eval(
        '[data-testid="row-bao-dp-worker-fictional-subscriber"]',
        el => el.textContent,
      );
      assert.match(reportRow, /2026-12/);
      assert.match(reportRow, /\$125\.00/);
      assert.match(reportRow, /\$100\.00/);
      assert.match(reportRow, /\$25\.00/);
      assert.match(reportRow, /Partially paid/);
      const duplicateRow = await page.$eval(
        '[data-testid="row-bao-dp-s1-duplicate-fictional-subscriber-2026-11"]',
        el => el.textContent,
      );
      assert.match(duplicateRow, /2026-11/);
      assert.equal((duplicateRow.match(/\$125\.00/g) ?? []).length, 2);
      assert.ok(requests.some(url => new URL(url, "http://fixture").searchParams.get("status") === null));
    }],
  ] });
  await page.click('[data-testid="select-bao-dp-status"]');
  await page.waitForSelector('[role="option"]');
  const option = await page.$$eval('[role="option"]', options => {
    const match = options.find(el => el.textContent?.trim() === "Partially paid");
    if (!match) throw new Error("Partially paid status option is missing");
    const { x, y, width, height } = match.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  await page.mouse.click(option.x, option.y);
  await page.waitForFunction(() => location.pathname === "/bao/dp/workers" &&
    location.search === "?status=partially_paid");
  await page.waitForSelector('[data-testid="row-bao-dp-worker-fictional-subscriber"]');
  assert.ok(requests.some(url => new URL(url, "http://fixture").searchParams.get("status") === "partially_paid"));
  assert.equal(await page.$eval(
    '[data-testid="row-bao-dp-worker-fictional-subscriber"] a',
    el => el.getAttribute("href"),
  ), "/workers/fictional-subscriber/sitespecific/bao/dp");
  const rawApiRow = await page.evaluate(async () => {
    const response = await fetch("/api/sitespecific/bao/dp-report/workers");
    return (await response.json()).data[0];
  });
  assert.equal(rawApiRow.workerName, "Morgan Lancaster");
  assert.equal(rawApiRow.partnerName, "Casey Rivera");
}
