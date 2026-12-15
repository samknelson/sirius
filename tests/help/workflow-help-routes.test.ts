import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import {
  findSystemHelpsForPath,
  getAllSystemHelps,
  getSystemHelp,
  systemHelpEntriesHook,
  type SystemHelpEntry,
} from "../../server/help/system";
import { likePatternMatches } from "../../server/help/path-match";
import { sanitizeHtml } from "../../shared/utils/html";
import { createHelpRouteFixture } from "./fixtures/help-routes";

// Exercises the help framework mechanics using only a fictional test-only entry
// and a read-only local-help double — never pins specific product help copy.
let fixtureEnabled = false;
const fixtureHelp: SystemHelpEntry = {
  id: "system:fixture-framework-test",
  paths: ["/fixture/help", "/fixture/%/detail"],
  summary: "Fictional summary for testing the help framework.",
  details: "<p>Safe details</p><script>window.unsafe = true</script>",
};

const { localHelp, before, local, url, read } = createHelpRouteFixture({
  register() {
    alterHooks.registerSync(systemHelpEntriesHook, {
      id: "test.framework-help",
      component: "fixture.help",
      priority: 10,
      metadata: {},
      description: "Test-only help entry for framework verification",
      alter: (entries) => [...entries, fixtureHelp],
    });
  },
  enabled: (id) => id === "fixture.help" && fixtureEnabled,
});

describe("in-app help framework", () => {
  it("requires sign-in for listing, lookup, and individual entries", async () => {
    for (const path of [
      "/api/helps",
      "/api/helps/lookup?path=/fixture/help",
      `/api/helps/${fixtureHelp.id}`,
    ]) {
      expect((await fetch(url(path))).status).toBe(401);
    }
  });

  it("matches exact paths, % wildcards, and literal underscores without near-miss leaks", () => {
    expect(likePatternMatches("/fixture/help", "/fixture/help")).toBe(true);
    expect(likePatternMatches("/fixture/help", "/fixture/help/extra")).toBe(false);
    expect(likePatternMatches("/fixture/%/detail", "/fixture/123/detail")).toBe(true);
    expect(likePatternMatches("/fixture/%/detail", "/fixture/123/edit")).toBe(false);
    expect(likePatternMatches("/fixture/a_b", "/fixture/a_b")).toBe(true);
    expect(likePatternMatches("/fixture/a_b", "/fixture/axb")).toBe(false);
  });

  it("sanitizes HTML details and respects dynamic component availability", () => {
    fixtureEnabled = true;
    try {
      const entry = getSystemHelp(fixtureHelp.id);
      expect(entry?.source).toBe("system");
      expect(entry?.details).toBe("<p>Safe details</p>");
      expect(findSystemHelpsForPath("/fixture/help").map((e) => e.id)).toContain(fixtureHelp.id);
      expect(findSystemHelpsForPath("/fixture/abc/detail").map((e) => e.id)).toContain(fixtureHelp.id);
      expect(findSystemHelpsForPath("/fixture/other").map((e) => e.id)).not.toContain(fixtureHelp.id);
    } finally {
      fixtureEnabled = false;
    }
    expect(getSystemHelp(fixtureHelp.id)).toBeUndefined();
  });

  it("lists sanitized built-in entries alongside local help without mutating local rows", async () => {
    fixtureEnabled = true;
    try {
      const response = await read("/api/helps");
      expect(response.status).toBe(200);
      const entries = await response.json();
      for (const expected of getAllSystemHelps()) {
        expect(entries).toContainEqual(expected);
        if (expected.details) {
          expect(expected.details).toBe(sanitizeHtml(expected.details, "rich-document"));
        }
      }
      expect(entries).toContainEqual({ ...localHelp, source: "config" });
      expect(JSON.stringify(localHelp)).toBe(before);
      expect(local.create).not.toHaveBeenCalled();
      expect(local.update).not.toHaveBeenCalled();
      expect(local.delete).not.toHaveBeenCalled();
    } finally {
      fixtureEnabled = false;
    }
  });
});
