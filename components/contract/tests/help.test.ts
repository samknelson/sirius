import { describe, expect, it } from "vitest";
import { alterHooks } from "../../../shared/alter";
import { findSystemHelpsForPath, getSystemHelp } from "../../../server/help/system";
import "../server/help";

let enabled = true;
alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });

// Transferred F38 coverage: source omission removes this test with its owner.
describe("Contract's built-in guidance", () => {
  it("retains F38 routes, IDs and sanitized structure without leaking to near misses", () => {
    for (const path of ["/contracts", "/contract/example", "/contract/example/edit",
      "/contract/example/article/article/edit", "/contract/example/articles",
      "/contract/example/articles/outline", "/contract/example/articles/edit",
      "/contract/example/outline", "/contract/example/full-text", "/contract/example/logs"]) {
      expect(findSystemHelpsForPath(path).map(entry => entry.id)).toContain("system:contracts-articles");
    }
    expect(findSystemHelpsForPath("/contractual/example").map(entry => entry.id)).not.toContain("system:contracts-articles");
    expect(findSystemHelpsForPath("/contract/example/article/article/edit").map(entry => entry.id)).toContain("system:rich-editor-formatting");
    expect(getSystemHelp("system:contracts-articles")?.details).toContain("<h3>Purpose</h3>");
  });
  it("withdraws its help and shared-guide path while unavailable", () => {
    enabled = false;
    expect(getSystemHelp("system:contracts-articles")).toBeUndefined();
    expect(findSystemHelpsForPath("/contract/example/article/article/edit").map(entry => entry.id)).not.toContain("system:rich-editor-formatting");
    enabled = true;
  });
});
