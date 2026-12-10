import { describe, expect, it, vi } from "vitest";
import { createEnrollmentDispatchFixture } from "./fixtures/enrollment-dispatch";
import { withEnrollmentBrowser } from "./fixtures/enrollment-browser";
import { electionStorage } from "./fixtures/election-storage";
import { verifyEnrollmentDependentAge } from "./fixtures/enrollment-dependent-age-browser";

import { storage } from "../../../../server/storage";
import { wizardPluginRegistry } from "../../../../server/plugins/wizards/registry";
import { benefitElectionEnrollmentPlugin } from "../../server/plugins/wizards/plugins/benefit-election-enrollment";
import { lifeEventEnrollmentPlugin } from "../../server/plugins/wizards/plugins/life-event-enrollment";
import { computeDefaultEffectiveDate } from "../../server/plugins/wizards/enrollment/foundation";

const plugins = [benefitElectionEnrollmentPlugin, lifeEventEnrollmentPlugin];
const fixture = createEnrollmentDispatchFixture(plugins[0]);
const { state, seed, send, post } = fixture;

describe("real enrollment dispatcher and manifest contract", () => {
  it.each(plugins)("opts in only the affected steps for $id", async plugin => {
    const row = seed(plugin, "signature");
    const manifest = await wizardPluginRegistry.computeManifest(plugin, row as any);
    const expected = plugin.id === "life_event_enrollment"
      ? ["event_type", "dependents", "effective_date", "signature"]
      : ["benefits", "effective_date", "signature"];
    for (const step of manifest.steps) {
      expect(!!step.submitOnNext).toBe(expected.includes(step.id));
    }
  });

  it("audits every active step and component in both generic election wizards", () => {
    const expected: Record<string, Array<[string, string, boolean]>> = {
      benefit_election_enrollment: [
        ["employer_policy", "EmployerPolicyStep", false],
        ["benefits", "BenefitsStep", true],
        ["dependents", "DependentsStep", false],
        ["effective_date", "", true],
        ["signature", "SignatureStep", true],
        ["review", "ReviewPostStep", false],
      ],
      life_event_enrollment: [
        ["event_type", "", true],
        ["dependents", "LifeEventDependentsStep", true],
        ["effective_date", "", true],
        ["signature", "SignatureStep", true],
        ["review", "LifeEventReviewPostStep", false],
      ],
    };
    for (const plugin of plugins) {
      expect(plugin.steps.map(step => [
        step.id,
        step.component ?? "",
        !!step.submitOnNext,
      ])).toEqual(expected[plugin.id]);
    }
  });

  it("saves Life Event through Next and invalidates staged dependent changes when the event changes", async () => {
    const row = seed(plugins[1], "event_type", {
      eventType: "birth",
      eventAction: "add",
      dependents: [{ relationId: "staged-dependent" }],
      removedRelationshipIds: ["staged-relation"],
      pendingDocument: { fileId: "document-file", fileName: "birth.pdf" },
      dependentLookup: { status: "matched" },
    });
    const step = (await wizardPluginRegistry.computeManifest(plugins[1], row as any)).steps[0];
    expect(step.submitOnNext).toBe(true);
    expect((await post("event_type/submit", { eventType: "divorce" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").data).toMatchObject({
      eventType: "divorce",
      eventAction: "remove",
      dependents: [],
      removedRelationshipIds: [],
      pendingDocument: null,
      dependentLookup: null,
    });
    expect((await send("navigate", { direction: "next", expectedStep: "event_type" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("dependents");
    expect((await wizardPluginRegistry.computeManifest(plugins[1], state.rows.get("enrollment-fixture"))).steps[0]
      .state).toBe("completed");
  });

  it("requires authentication and refuses incomplete, ineligible, and conflicting benefits", async () => {
    seed();
    expect((await send("benefits/submit", { input: { benefitIds: ["medical"] } }, false)).status).toBe(401);
    for (const benefitIds of [[], ["not-eligible"], ["medical", "medical-alt"]]) {
      expect((await post("benefits/submit", { benefitIds })).status).toBe(500);
    }
    expect(state.events).toEqual([]);
    expect((await post("benefits/submit", { benefitIds: ["medical-alt"] })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").data.benefitIds).toEqual(["medical-alt"]);
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("benefits");
    expect((await send("navigate", { direction: "next", expectedStep: "benefits" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("dependents");
    expect((await send("navigate", { direction: "next", expectedStep: "benefits" })).status).toBe(409);
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("dependents");
  });

  it("retains server date schema/default and administrator overrides", async () => {
    seed(plugins[0], "effective_date");
    expect((await post("effective_date/submit", { startYmd: "bad-date" })).status).toBe(400);
    expect((await post("effective_date/submit", { startYmd: "2099-01-01" })).status).toBe(500);
    expect((await post("effective_date/submit", { startYmd: computeDefaultEffectiveDate() })).status).toBe(200);
    state.admin = true;
    expect((await post("effective_date/submit", { startYmd: "2099-01-01" })).status).toBe(200);
  });

  it.each(plugins)("persists shared signatures without posting for $id", async plugin => {
    seed(plugin, "signature");
    expect((await post("signature/submit", { signature: { type: "typed", value: "   " } })).status).toBe(500);
    expect((await post("signature/submit", { signature: { type: "typed", value: "Example Worker" } })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").status).toBe("draft");
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("signature");
    expect((await send("navigate", { direction: "next", expectedStep: "signature" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").currentStep).toBe(plugin.steps[plugin.steps.findIndex(s => s.id === "signature") + 1].id);
  });
});

describe("authenticated Chromium enrollment workflow", () => {
  it("saves before advancing, preserves errors and revisits, reloads persisted inputs, and renders help", async () => {
    seed();
    await withEnrollmentBrowser(fixture, async context => {
      const { page, base, sel, next, previous, active, disabled, screenshotPath } = context;
      await page.waitForSelector(sel("checkbox-benefit-medical"));
      expect(await page.$(sel("badge-currently-elected-medical"))).toBeTruthy();
      await page.click(sel("button-help-more-system:enrollment-next"));
      await page.waitForSelector('[role="dialog"]');
      expect(await page.$eval('[role="dialog"]', node => node.textContent)).toContain("does not post");
      expect(await page.$eval('[role="dialog"]', node => node.textContent)).toContain("First-time Enrollment");
      expect(await page.$eval('[role="dialog"]', node => node.textContent)).toContain("worker contact record");
      await page.keyboard.press("Escape");
      await page.waitForSelector('[role="dialog"]', { hidden: true });
      await page.click(sel("checkbox-benefit-medical"));
      expect(await disabled(next)).toBe(true);
      await page.click(sel("checkbox-benefit-medical-alt"));
      state.failSave = true;
      await page.click(next);
      await page.waitForFunction(() => document.body.textContent?.includes("Fixture persistence unavailable"));
      await active("benefits");
      expect(await page.$eval(sel("checkbox-benefit-medical-alt"), node => node.getAttribute("aria-checked"))).toBe("true");
      state.failSave = false;
      state.holdSave = new Promise(resolve => { state.release = resolve; });
      await page.click(next);
      await page.waitForFunction(() => (document.querySelector('[data-testid="button-next-step"]') as HTMLButtonElement).disabled);
      expect(await disabled(previous)).toBe(true);
      expect(state.rows.get("enrollment-fixture").currentStep).toBe("benefits");
      state.release!(); state.holdSave = undefined;
      await active("dependents");
      expect(state.events.slice(-2)).toEqual(["save", "navigate"]);
      await page.click(previous);
      await active("benefits");
      expect(await page.$eval(sel("checkbox-benefit-medical-alt"), node => node.getAttribute("aria-checked"))).toBe("true");
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector(sel("checkbox-benefit-medical-alt"));
      expect(await page.$eval(sel("checkbox-benefit-medical-alt"), node => node.getAttribute("aria-checked"))).toBe("true");
      await page.screenshot({ path: screenshotPath("benefits.png"), fullPage: true });
      // Life Event shares the editable date and every signature capture mode.
      seed(plugins[1], "effective_date", { startYmd: computeDefaultEffectiveDate() });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector('input[type="date"]');
      await page.$eval('input[type="date"]', node => {
        const input = node as HTMLInputElement;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(await disabled(next)).toBe(true);
      const defaultDate = computeDefaultEffectiveDate();
      await page.$eval('input[type="date"]', (node, value) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, value);
        node.dispatchEvent(new Event("input", { bubbles: true }));
      }, defaultDate);
      await page.click(next);
      await active("signature");
      await page.click(sel("button-signature-mode-drawn"));
      expect(await disabled(next)).toBe(true);
      const canvas = await page.$("canvas");
      const bounds = (await canvas!.boundingBox())!;
      await page.mouse.move(bounds.x + 30, bounds.y + 30);
      await page.mouse.down();
      await page.mouse.move(bounds.x + 130, bounds.y + 70, { steps: 8 });
      await page.mouse.up();
      expect(await disabled(next)).toBe(false);
      await page.screenshot({ path: screenshotPath("drawn-signature.png"), fullPage: true });
      await page.click(next);
      await active("review");
      expect(state.rows.get("enrollment-fixture").data.signature.type).toBe("drawn");
      await page.click(previous);
      await active("signature");
      await page.click(sel("button-signature-mode-upload"));
      expect(await disabled(next)).toBe(true);
      await page.$eval("#signature-file", node => {
        const files = new DataTransfer();
        files.items.add(new File(["invalid content"], "signature.txt", { type: "text/plain" }));
        (node as HTMLInputElement).files = files.files;
        node.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.click(next);
      await page.waitForFunction(() => document.body.textContent?.includes("Unsupported file type"));
      await active("signature");
      expect(await page.$(sel("alert-signature-captured"))).toBeNull();
      await page.$eval("#signature-file", node => {
        const files = new DataTransfer();
        files.items.add(new File(["%PDF-1.4\nfixture"], "signature.pdf", { type: "application/pdf" }));
        (node as HTMLInputElement).files = files.files;
        node.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.click(next);
      await active("review");
      expect(state.rows.get("enrollment-fixture").data.signature).toMatchObject({
        type: "upload", fileId: "signature-file", fileName: "signature.pdf",
      });
      await page.click(previous);
      await active("signature");
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector(sel("alert-signature-captured"));
      expect(await disabled(next)).toBe(false);
      await page.screenshot({ path: screenshotPath("authenticated-flow.png"), fullPage: true });

      const chooseEnum = async (selector: string, label: string) => {
        await page.click(selector);
        await page.waitForSelector('[role="option"]');
        const options = await page.$$('[role="option"]');
        for (const option of options) {
          if ((await option.evaluate(node => node.textContent))?.includes(label)) {
            await option.click();
            return;
          }
        }
        const offered = await page.$$eval('[role="option"]', nodes => nodes.map(node => node.textContent?.trim()));
        throw new Error(`Choice not offered: ${label}; offered: ${offered.join(" | ")}`);
      };

      // Life Event: change the saved event, discard its staged add selection,
      // remove a current dependent, and save the linked contact gender on Next.
      const sourceElection = {
        id: "source-election-fixture",
        workerId: "worker-fixture",
        relationshipIds: ["relation-1"],
        relationships: [{ id: "relation-1", coveredWorkerId: "dependent-fixture" }],
      };
      vi.spyOn(electionStorage(), "getViewById").mockResolvedValue(sourceElection as any);
      vi.spyOn(electionStorage(), "getActiveViewByWorker").mockResolvedValue(sourceElection as any);
      vi.mocked(storage.workers.getWorker).mockImplementation(async id =>
        ({ id, contactId: id === "dependent-fixture" ? "contact-dependent" : "contact-worker" }) as any);
      let savedGenderCalc = "Current designation";
      vi.mocked(storage.contacts.getContact).mockImplementation(async () => ({
        id: "contact-dependent", birthDate: state.dependentDob,
        genderCalc: savedGenderCalc,
      } as any));
      const genderWrite = vi.mocked(storage.workers.updateWorkerContactGender);
      genderWrite.mockClear();
      genderWrite.mockImplementation(async (_workerId, gender, genderNota) => {
        savedGenderCalc = gender === "gender-nota" ? genderNota || "" : "Female";
        return undefined as any;
      });
      seed(plugins[1], "event_type", {
        workerId: "worker-fixture",
        sourceElectionId: "source-election-fixture",
        eventType: "birth",
        eventAction: "add",
        dependents: [{ relationId: "staged-add" }],
        currentRelationshipIds: ["relation-1"],
        currentRelationships: [{ relationId: "relation-1", label: "Fictional Dependent" }],
        removedRelationshipIds: [],
      });
      await page.goto(`${base}/wizards/enrollment-fixture`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-testid="select-root_eventType"]');
      await chooseEnum('[data-testid="select-root_eventType"]', "Divorce");
      await page.click(next);
      await active("dependents");
      expect(state.rows.get("enrollment-fixture").data).toMatchObject({
        eventType: "divorce", eventAction: "remove", dependents: [],
      });
      await page.waitForSelector(sel("row-current-dependent-relation-1"));
      await chooseEnum(sel("row-current-dependent-relation-1") + " [data-testid='select-dependent-gender']", "Specify Gender");
      await page.type(sel("input-dependent-gender-nota"), "Nonbinary");
      await page.click(sel("button-remove-dependent-relation-1"));
      await page.waitForFunction(() => !(document.querySelector('[data-testid="button-next-step"]') as HTMLButtonElement).disabled);
      await page.click(next);
      await active("effective_date");
      expect(genderWrite).toHaveBeenCalledWith("dependent-fixture", "gender-nota", "Nonbinary");
      await page.click(previous);
      await active("dependents");
      expect(await page.$eval(sel("row-current-dependent-relation-1"), node => node.textContent))
        .toContain("Current designation: Nonbinary");
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector(sel("row-current-dependent-relation-1"));
      expect(await page.$eval(sel("row-current-dependent-relation-1"), node => node.textContent))
        .toContain("Current designation: Nonbinary");

      await verifyEnrollmentDependentAge(context, fixture, plugins);
      await page.click(sel("button-help-more-system:enrollment-next"));
      await page.waitForSelector('[role="dialog"]');
      expect(await page.$eval('[role="dialog"]', node => node.textContent)).toContain("26th birthday");
      expect(await page.$eval('[role="dialog"]', node => node.textContent)).toContain("Responsible Party");
      await page.$eval('[role="dialog"]', node => {
        const paragraphs = Array.from(node.querySelectorAll("p"));
        paragraphs.find(paragraph => paragraph.textContent?.includes("Starting on the dependent's 26th birthday"))
          ?.scrollIntoView({ block: "center" });
      });
      await page.screenshot({ path: screenshotPath("dependent-age-help.png") });
      await page.keyboard.press("Escape");
      await page.waitForSelector('[role="dialog"]', { hidden: true });
      // Exercise worker-page help with authenticated fixture cookies and the
      // actual HelpDisplay. No application authentication bypass is added.
      const helpFixture = state.rows.get("enrollment-fixture");
      for (const [path, helpId, text] of [
        ["/workers/fixture/elections/current", "system:elections-current", "own linked worker"],
        ["/workers/fixture/elections/list", "system:elections-current", "New Election"],
      ]) {
        const recordId = path.split("/").at(-1)!;
        state.rows.set(recordId, { ...helpFixture, id: recordId });
        await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector(sel(`button-help-more-${helpId}`));
        await page.click(sel(`button-help-more-${helpId}`));
        await page.waitForSelector('[role="dialog"]');
        expect(await page.$eval('[role="dialog"]', node => node.textContent)).toContain(text);
      }
    });
  }, 180000);
});
