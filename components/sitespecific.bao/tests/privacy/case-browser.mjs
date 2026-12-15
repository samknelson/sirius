import assert from "node:assert/strict";
import { cobraFixture, caseFixtures, narrative } from "./case-data.ts";
import { until, verifyMaskScenarios } from "../../../system.mask_mode/tests/privacy/browser-helpers.mjs";

export function registerCaseFixture(app) {
  const requests = [];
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
  return requests;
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
