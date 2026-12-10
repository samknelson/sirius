import { createEnrollmentDispatchFixture } from "../../../trust.benefits/tests/wizards/fixtures/enrollment-dispatch";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { storage } from "../../../../server/storage";
import { wizardPluginRegistry } from "../../../../server/plugins/wizards/registry";
import { openEnrollmentEnrollmentPlugin } from "../../server/plugins/wizards/plugins/open-enrollment-enrollment";
import { baoCobraEnrollmentPlugin } from "../../server/plugins/wizards/plugins/bao-cobra-enrollment";

const plugins = [openEnrollmentEnrollmentPlugin, baoCobraEnrollmentPlugin];
const { state, seed, post, send } = createEnrollmentDispatchFixture(plugins[0]);
beforeAll(() => { vi.spyOn(storage.baoCobraRates, "tableExists").mockResolvedValue(false); });

describe("owned enrollment dispatcher and manifest contract", () => {
  it.each(plugins)("opts in only the affected steps for $id", async plugin => {
    const manifest = await wizardPluginRegistry.computeManifest(plugin, seed(plugin, "signature") as any);
    const expected = plugin.id === "bao_cobra_enrollment"
      ? ["coverage", "covered_people", "signature"] : ["benefits", "effective_date", "signature"];
    for (const step of manifest.steps) expect(!!step.submitOnNext).toBe(expected.includes(step.id));
  });
  it("retains every active step and component in both owned enrollment wizards", () => {
    const expected: Record<string, Array<[string, string, boolean]>> = {
      open_enrollment_enrollment: [
        ["employer_policy", "EmployerPolicyStep", false], ["benefits", "BenefitsStep", true],
        ["dependents", "DependentsStep", false], ["effective_date", "", true],
        ["signature", "SignatureStep", true], ["review", "ReviewPostStep", false],
      ],
      bao_cobra_enrollment: [
        ["coverage", "", true], ["covered_people", "CobraCoveredPeopleStep", true],
        ["signature", "SignatureStep", true], ["review", "CobraReviewPostStep", false],
      ],
    };
    for (const plugin of plugins) {
      expect(plugin.steps.map(step => [step.id, step.component ?? "", !!step.submitOnNext])).toEqual(expected[plugin.id]);
    }
  });
  it("builds COBRA choices from the case and restores the saved choice", async () => {
    const row = seed(plugins[1], "coverage", {
      coverageOptions: [{ kind: "medical", benefitId: "medical", benefitName: "Medical" }],
      coverageChoice: "medical",
    });
    const coverage = (await wizardPluginRegistry.computeManifest(plugins[1], row as any)).steps[0];
    expect(coverage.schema!.properties!.coverageChoice.oneOf).toEqual([
      { const: "medical", title: "Medical only (Medical)" },
    ]);
    expect(coverage.schema!.properties!.coverageChoice.default).toBe("medical");
    expect((await post("coverage/submit", { coverageChoice: "dental" })).status).toBeGreaterThanOrEqual(400);
    expect((await post("coverage/submit", { coverageChoice: "medical" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").data.coverageChoice).toBe("medical");
    expect((await send("navigate", { direction: "next", expectedStep: "coverage" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("covered_people");
  });
  it("validates covered people against loaded relations and handles dependent-owned cases", async () => {
    state.matched = true;
    seed(plugins[1], "covered_people", {
      isSubscriberCase: true, subscriberWorkerId: "subscriber-fixture", selectedRelationIds: [],
    });
    expect((await post("covered_people/submit", { relationIds: ["not-active"] })).status).toBe(500);
    expect((await post("covered_people/submit", { relationIds: ["dependent-relation", "dependent-relation"] })).status).toBe(500);
    expect((await post("covered_people/submit", { relationIds: ["dependent-relation"] })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").data).toMatchObject({
      selectedRelationIds: ["dependent-relation"], coveredPeopleConfirmed: true,
    });
    state.matched = false;
    seed(plugins[1], "covered_people", {
      isSubscriberCase: false, subscriberWorkerId: "subscriber-fixture", selectedRelationIds: [],
    });
    expect((await post("covered_people/submit", { relationIds: [] })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").data).toMatchObject({
      selectedRelationIds: [], coveredPeopleConfirmed: true,
    });
    expect((await send("navigate", { direction: "next", expectedStep: "covered_people" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("signature");
  });
  it("keeps Open Enrollment's fixed date even for an administrator", async () => {
    state.admin = true;
    seed(plugins[0], "effective_date", { forcedStartYmd: "2027-01-01", startYmd: "2027-01-01" });
    expect((await post("effective_date/submit", { startYmd: "2099-01-01" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").data.startYmd).toBe("2027-01-01");
  });
  it.each(plugins)("persists signatures without posting for $id", async plugin => {
    seed(plugin, "signature");
    expect((await post("signature/submit", { signature: { type: "typed", value: "   " } })).status).toBe(500);
    expect((await post("signature/submit", { signature: { type: "typed", value: "Example Worker" } })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").status).toBe("draft");
    expect(state.rows.get("enrollment-fixture").currentStep).toBe("signature");
    expect((await send("navigate", { direction: "next", expectedStep: "signature" })).status).toBe(200);
    expect(state.rows.get("enrollment-fixture").currentStep)
      .toBe(plugin.steps[plugin.steps.findIndex(step => step.id === "signature") + 1].id);
  });
});
