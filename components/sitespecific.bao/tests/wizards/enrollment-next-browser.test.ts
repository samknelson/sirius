import { createEnrollmentDispatchFixture } from "../../../trust.benefits/tests/wizards/fixtures/enrollment-dispatch";
import { withEnrollmentBrowser } from "../../../trust.benefits/tests/wizards/fixtures/enrollment-browser";
import { verifyEnrollmentDependentAge } from "../../../trust.benefits/tests/wizards/fixtures/enrollment-dependent-age-browser";
import { beforeAll, expect, it, vi } from "vitest";
import { storage } from "../../../../server/storage";
import { openEnrollmentEnrollmentPlugin } from "../../server/plugins/wizards/plugins/open-enrollment-enrollment";
import { baoCobraEnrollmentPlugin } from "../../server/plugins/wizards/plugins/bao-cobra-enrollment";
import { baoCobraHelp } from "../../server/help/system/bao-cobra";

const fixture = createEnrollmentDispatchFixture(openEnrollmentEnrollmentPlugin, { systemHelpEntries: [baoCobraHelp] });
const { state, seed } = fixture;
beforeAll(() => { vi.spyOn(storage.baoCobraRates, "tableExists").mockResolvedValue(false); });

it("preserves owned dates, signatures, covered-people pricing, dependent validation, and help", async () => {
  state.admin = true;
  seed(openEnrollmentEnrollmentPlugin, "effective_date", { forcedStartYmd: "2027-01-01", startYmd: "2027-01-01" });
  await withEnrollmentBrowser(fixture, async context => {
    const { page, base, sel, next, previous, active, disabled } = context;
    await page.waitForSelector('input[type="date"]');
    expect(await disabled(next)).toBe(false);
    expect(await page.$eval('input[type="date"]', node =>
      (node as HTMLInputElement).readOnly || (node as HTMLInputElement).disabled)).toBe(true);
    await page.click(next);
    await active("signature");
    await page.type("#typed-signature", "Example Worker");
    await page.click(next);
    await active("review");
    expect(state.rows.get("enrollment-fixture").data.signature.value).toBe("Example Worker");
    await page.click(previous);
    await active("signature");
    await page.waitForSelector(sel("alert-signature-captured"));
    const saveCount = state.events.filter(event => event === "save").length;
    await page.click(next);
    await active("review");
    expect(state.events.filter(event => event === "save")).toHaveLength(saveCount);
    seed(baoCobraEnrollmentPlugin, "signature", {
      signature: { type: "typed", value: "Captured Name", signedAt: new Date().toISOString() },
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(sel("alert-signature-captured"));
    await page.type("#typed-signature", "Replacement Name");
    state.failNavigation = true;
    await page.click(next);
    await page.waitForFunction(() => document.body.textContent?.includes("Your entry was saved"));
    expect(await page.$eval("#typed-signature", node => (node as HTMLInputElement).value)).toBe("Replacement Name");
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("signature");
    state.failNavigation = false;
    await page.click(next);
    await active("review");
    expect(state.rows.get("enrollment-fixture").status).toBe("draft");
    const chooseEnum = async (selector: string, label: string) => {
      await page.click(selector);
      await page.waitForSelector('[role="option"]');
      for (const option of await page.$$('[role="option"]')) {
        if ((await option.evaluate(node => node.textContent))?.includes(label)) {
          await option.click();
          return;
        }
      }
      throw new Error(`Choice not offered: ${label}`);
    };
    state.matched = true;
    seed(baoCobraEnrollmentPlugin, "coverage", {
      workerName: "Fictional Subscriber", caseId: "cobra-case-fixture",
      subscriberWorkerId: "worker-fixture", coveredPersonWorkerId: "worker-fixture", isSubscriberCase: true,
      coverageOptions: [
        { kind: "medical", benefitId: "medical", benefitName: "Medical" },
        { kind: "dental", benefitId: "dental", benefitName: "Dental" },
      ], coverageChoice: "medical",
    });
    await page.goto(`${base}/wizards/enrollment-fixture`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="select-root_coverageChoice"]');
    await chooseEnum('[data-testid="select-root_coverageChoice"]', "Both medical and dental");
    await page.click(next);
    await active("covered_people");
    expect(state.rows.get("enrollment-fixture").data.coverageChoice).toBe("both");
    await page.click(previous);
    await active("coverage");
    expect(await page.$eval('[data-testid="select-root_coverageChoice"]', node => node.textContent)).toContain("Both medical and dental");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="select-root_coverageChoice"]');
    expect(await page.$eval('[data-testid="select-root_coverageChoice"]', node => node.textContent)).toContain("Both medical and dental");
    await page.click(next);
    await active("covered_people");
    await page.waitForSelector(sel("checkbox-dependent-dependent-relation"));
    await page.click(sel("checkbox-dependent-dependent-relation"));
    expect(await page.$(sel("button-save-covered-people"))).toBeNull();
    expect(await page.$eval(sel("text-pending-covered-people-price"), node => node.textContent)).toContain("not saved yet");
    expect(await page.$eval(sel("alert-covered-lives"), node => node.textContent)).toContain("Saved selection price (1 covered, tier 1)");
    await page.click(next);
    await active("signature");
    expect(state.rows.get("enrollment-fixture").data.selectedRelationIds).toEqual(["dependent-relation"]);
    await page.click(previous);
    await active("covered_people");
    await page.waitForFunction(() =>
      document.querySelector('[data-testid="checkbox-dependent-dependent-relation"]')?.getAttribute("aria-checked") === "true");
    expect(await page.$eval(sel("alert-covered-lives"), node => node.textContent)).toContain("Current saved selection price");
    expect(await page.$eval(sel("alert-covered-lives"), node => node.textContent)).toContain("Covered lives: 2");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() =>
      document.querySelector('[data-testid="checkbox-dependent-dependent-relation"]')?.getAttribute("aria-checked") === "true");
    await page.click(next);
    await active("signature");
    await page.type("#typed-signature", "Fictional Subscriber");
    await page.click(next);
    await active("review");
    expect(await page.$eval(sel("text-review-coverage"), node => node.textContent)).toContain("Medical and dental");
    expect(await page.$eval(sel("text-price-total"), node => node.textContent)).toBe("—");
    expect(await page.$eval(sel("section-pricing"), node => node.textContent)).toContain("Total (2 covered, tier 2)");
    expect(state.rows.get("enrollment-fixture").data.selectedRelationIds).toEqual(["dependent-relation"]);
    state.matched = false;
    seed(baoCobraEnrollmentPlugin, "covered_people", {
      workerName: "Fictional Dependent", caseId: "cobra-dependent-case-fixture",
      subscriberWorkerId: "subscriber-fixture", coveredPersonWorkerId: "worker-fixture", isSubscriberCase: false,
      coverageOptions: [{ kind: "dental", benefitId: "dental", benefitName: "Dental" }], coverageChoice: "dental",
    });
    await page.goto(`${base}/wizards/enrollment-fixture`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(sel("row-covered-self"));
    expect(await disabled(next)).toBe(false);
    expect(await page.$(sel("checkbox-dependent-dependent-relation"))).toBeNull();
    await page.click(next);
    await active("signature");
    expect(state.rows.get("enrollment-fixture").data).toMatchObject({
      coveredPeopleConfirmed: true, selectedRelationIds: [],
    });
    await verifyEnrollmentDependentAge(context, fixture, [openEnrollmentEnrollmentPlugin]);
    const helpFixture = state.rows.get("enrollment-fixture");
    state.rows.set("cobra", { ...helpFixture, id: "cobra" });
    await page.goto(`${base}/workers/fixture/sitespecific/bao/cobra`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(sel("button-help-more-system:bao-cobra-lifecycle"));
    await page.click(sel("button-help-more-system:bao-cobra-lifecycle"));
    await page.waitForSelector('[role="dialog"]');
    expect(await page.$eval('[role="dialog"]', node => node.textContent)).toContain("Worker self-service");
  }, {
    registryPath: "components/sitespecific.bao/tests/wizards/enrollment-browser-registry.ts", cacheName: "bao",
  });
}, 180000);
