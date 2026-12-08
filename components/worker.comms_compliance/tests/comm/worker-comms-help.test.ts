import { describe, expect, it } from "vitest";
import { findSystemHelpsForPath, getSystemHelp, systemHelpEntriesHook } from "../../../../server/help/system";
import { workerCommsComplianceHelp } from "../../server/help";
import { sanitizeHtml } from "@shared/utils/html";
import { alterHooks } from "../../../../shared/alter";

let enabled = true;
alterHooks.registerSync(systemHelpEntriesHook, {
  id: "test.worker-comms-compliance-help",
  component: "worker.comms_compliance",
  priority: 0,
  metadata: {},
  description: "Exercise Worker Comms Compliance built-in help",
  alter: entries => [...entries, workerCommsComplianceHelp],
});
alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });

describe("worker communication report help", () => {
  it("appears only on the exact report page, not other worker/help/API screens", () => {
    const id = workerCommsComplianceHelp.id;
    expect(findSystemHelpsForPath("/workers/comms-compliance").some(h => h.id === id)).toBe(true);
    for (const path of ["/workers", "/workers/worker", "/workers/comms-compliance/", "/workers/comms-compliance/history",
      "/workers/comms-compliance-other", "/Workers/comms-compliance", "/config/helps", "/api/worker-comms-compliance"]) {
      expect(findSystemHelpsForPath(path).some(h => h.id === id)).toBe(false);
    }
  });
  it("retains meaningful sections through the shared sanitizer and declares the no-send boundary", () => {
    const help = getSystemHelp(workerCommsComplianceHelp.id)!;
    expect(help.source).toBe("system");
    expect(help.details).toBe(sanitizeHtml(workerCommsComplianceHelp.details!, "rich-document"));
    // Optional action/benefit guidance is contributed by its owner.
    for (const text of ["<h3>Purpose</h3>", "Only admins", "Running this report does not send", "include both calendar days",
      "not proof of physical receipt"]) expect(help.details).toContain(text);
    expect(help.details).not.toContain("Bulk handoff");
    expect(help.summary).not.toMatch(/[<>]/);
  });
  it("withdraws help when the component is disabled", () => {
    enabled = false;
    try {
      expect(getSystemHelp(workerCommsComplianceHelp.id)).toBeUndefined();
    } finally {
      enabled = true;
    }
  });
});
