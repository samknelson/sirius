import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "../../../../shared/alter";
import { findSystemHelpsForPath, getSystemHelp, systemHelpEntriesHook } from "../../../../server/help/system";
import { sanitizeHtml } from "../../../../shared/utils/html";
import { registerBenefitHelp } from "../../server/help";
import { dependentAgeHelp, electionGuidedEnrollmentHelp } from "../../server/help/system/benefits-workflows";
let enabled = true;
beforeAll(() => {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.worker-comms-stub", component: "test.host", priority: 0, metadata: {},
    description: "Provide a host help stub so benefit host-guidance is testable without worker.comms_compliance",
    alter: entries => [...entries, {
      id: "system:worker-comms-compliance" as const,
      paths: ["/workers/comms-compliance"],
      summary: "Worker comms compliance stub",
      details: "<p>Base<!-- population-prerequisites --><!-- population-instructions --><!-- population-calendar --></p>",
    }],
  });
  registerBenefitHelp();
  alterHooks.close({ isKnown: () => true, isEnabled: id => id === "test.host" || enabled, isEnabledSync: id => id === "test.host" || enabled });
});
const idsFor = (path: string) => findSystemHelpsForPath(path).map(entry => entry.id);
describe("benefit workflow guidance", () => {
  it("documents dependent birthday checks without matching unrelated routes", () => {
    const help = getSystemHelp("system:enrollment-next")!;
    for (const text of ["dependent's date of birth", "25th birthday", "26th birthday",
      "Parent of Handicapped Child", "Domestic Partner", "Ex Spouse", "Guardian",
      "Responsible Party", "Spouse", "March 1", "Check for existing record"]) {
      expect(help.details).toContain(text);
      expect(dependentAgeHelp).toContain(text);
    }
    expect(electionGuidedEnrollmentHelp).toContain("Gender is optional");
    expect(help.details).toBe(sanitizeHtml(help.details!, "rich-document"));
    expect(help.details).toContain("Use this guidance for enrollment wizards");
    expect(help.details).toContain("does not post");
    expect(idsFor("/wizards/fictional")).toContain(help.id);
    for (const path of ["/wizards", "/__mockup/", "/workers/example/relations",
      "/trust/enrollment-queue", "/workers/example"]) expect(idsFor(path)).not.toContain(help.id);
  });
  it("documents eligibility defaults, manual choices and feedback", () => {
    const help = getSystemHelp("system:benefits-eligibility-test")!;
    expect(help.paths).toEqual(["/workers/%/benefits/eligibility"]);
    for (const text of ["most recent election", "employer and start date", "home-employer policy",
      "system default", "Choose a different policy manually", "Changing the policy clears the selected benefit",
      "type is named Medical", "coverage year and month", "no Medical history exists",
      "not offered by the selected policy", "an older matching benefit is not substituted",
      "You can change the benefit before evaluating", "manual selection is not overwritten",
      "results appear below the form", "error appears there instead", "keyboard focus",
      "does not change the worker's assignment"]) expect(help.details).toContain(text);
    expect(help.details).toBe(sanitizeHtml(help.details!, "rich-document"));
    expect(idsFor("/workers/example/benefits/eligibility")).toContain(help.id);
    for (const path of ["/workers/example/benefits/current", "/workers/example/benefits/eligibility/nested"]) {
      expect(idsFor(path)).not.toContain(help.id);
    }
  });
  it("explains host controls only while their owner is available", () => {
    expect(getSystemHelp("system:benefit-policy-configuration")!.paths).toContain("/trust-benefits");
    expect(getSystemHelp("system:rich-editor-formatting")!.paths).toContain("/trust-benefits/%/edit");
    expect(getSystemHelp("system:worker-directory")!.details).toContain("earliest retained role coverage");
    expect(getSystemHelp("system:worker-comms-compliance")!.details).toContain("continuous coverage is not required");
    expect(idsFor("/policies/example/eligibility")).toContain("system:eligibility-plugin-configuration");
    try {
      enabled = false;
      expect(getSystemHelp("system:benefit-policy-configuration")!.paths).not.toContain("/trust-benefits");
      expect(getSystemHelp("system:benefit-policy-configuration")!.details).not.toContain("coverage grant");
      expect(getSystemHelp("system:rich-editor-formatting")!.paths).not.toContain("/trust-benefits/%/edit");
      expect(getSystemHelp("system:worker-directory")!.details).not.toContain("Subscriber and Dependent");
      expect(getSystemHelp("system:worker-comms-compliance")!.details).not.toContain("monthly facts");
      expect(idsFor("/policies/example/eligibility")).not.toContain("system:eligibility-plugin-configuration");
    } finally { enabled = true; }
  });
});
