import { describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { bulkHelp, extendBulkHelp } from "../../server/help";
import { findSystemHelpsForPath, getSystemHelp, systemHelpEntriesHook } from "../../../../server/help/system";
import { sanitizeHtml } from "@shared/utils/html";

let enabled = true;
alterHooks.registerSync(systemHelpEntriesHook, {
  id: "test.worker-comms-stub", component: "test.host", priority: 0, metadata: {},
  description: "Provide a host help stub so bulk handoff guidance is testable without worker.comms_compliance",
  alter: entries => [...entries, {
    id: "system:worker-comms-compliance" as const,
    paths: ["/workers/comms-compliance"],
    summary: "Worker comms compliance stub",
    details: "<p>Base</p><!-- bulk-handoff -->",
  }],
});
alterHooks.registerSync(systemHelpEntriesHook, {
  id: "test.bulk-help", component: "bulk", priority: 10, metadata: {},
  description: "Exercise the owner's built-in help declarations",
  alter: entries => [...entries.map(extendBulkHelp), ...bulkHelp],
});
alterHooks.close({ isKnown: () => true, isEnabled: id => id === "test.host" || enabled, isEnabledSync: id => id === "test.host" || enabled });

describe("Bulk Messaging built-in help", () => {
  it("keeps the original IDs, paths and sanitized delivery instructions", () => {
    for (const entry of bulkHelp) {
      expect(getSystemHelp(entry.id)?.details).toBe(sanitizeHtml(entry.details!, "rich-document"));
    }
    expect(findSystemHelpsForPath("/bulk/example/deliver").map(x => x.id))
      .toContain("system:bulk-message-delivery");
    expect(findSystemHelpsForPath("/bulk/example/message").map(x => x.id))
      .not.toContain("system:bulk-message-delivery");
    expect(getSystemHelp("system:bulk-message-delivery")?.details).toMatch(/outstanding|remaining/i);
    expect(getSystemHelp("system:employer-compliance-monitor")?.details).toContain("must not replace that saved report");
    for (const text of ["Neither action sends", "drafts", "recipient/channel"]) {
      expect(getSystemHelp("system:worker-comms-compliance")?.details).toContain(text);
    }
  });
  it("withdraws owned help and shared additions when disabled", () => {
    enabled = false;
    try {
      expect(getSystemHelp("system:bulk-message-preparation")).toBeUndefined();
      expect(getSystemHelp("system:studio-public-images")?.paths).not.toContain("/bulk/%/message");
      expect(getSystemHelp("system:employer-compliance-monitor")?.details).not.toContain("saved report");
    } finally { enabled = true; }
  });
});
