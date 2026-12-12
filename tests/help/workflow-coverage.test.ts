import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findSystemHelpsForPath, getAllSystemHelps, getSystemHelp } from "../../server/help/system";
import { likePatternMatches, segmentPatternMatches } from "../../server/help/path-match";
import { resolvePageHelp } from "../../server/help/resolver";
import { alterHooks } from "../../shared/alter";
import { HELP_AUDIENCE_PRECEDENCE } from "../../shared/help";
import { sanitizeHtml } from "../../shared/utils/html";

if (!alterHooks.isClosed()) {
  alterHooks.close({ isKnown: () => true, isEnabled: () => false, isEnabledSync: () => false });
}

const pluginKinds = [
  "trust-eligibility", "dispatch-eligibility", "charge", "event-notifier", "cron",
  "payment-gateway", "dashboard", "data-retention", "denorm", "quicksearch",
  "worker-list", "client-injection", "web-service", "trust-provider-edi",
];

function concretePaths(template: string): string[] {
  if (template === "/admin/oneoff/:pluginId") return ["/admin/oneoff/s1-migration", "/admin/oneoff/example"];
  if (template === "/config/options/:type/list") {
    return ["/config/options/example/list", "/config/options/worker-relation-type/list"];
  }
  if (template === "/admin/plugin-configs/:kind") {
    return pluginKinds.map((kind) => `/admin/plugin-configs/${kind}`);
  }
  const optional = /\/:\w+\?/.exec(template);
  if (optional) {
    return [
      ...concretePaths(template.replace(optional[0], "")),
      ...concretePaths(template.replace("?", "")),
    ];
  }
  return [template.replace(/:\w+/g, "example")];
}

const app = readFileSync("client/src/App.tsx", "utf8");
const browserPaths = [
  ...new Set(
    [...app.matchAll(/<(?:ProtectedRoute|Route)\b[^>]*?path="([^"]+)"/gs)]
      .flatMap((match) => concretePaths(match[1])),
  ),
];

const idsFor = (path: string) => findSystemHelpsForPath(path).map((entry) => entry.id);

describe("contextual single-guide help registry and resolution", () => {
  it("resolves zero ambiguous ties across every concrete app route, audience, and wizard type", () => {
    const all = getAllSystemHelps();
    const wizardTypes = [
      null,
      "trust_provider_edi",
      "benefit_election_enrollment",
      "open_enrollment_enrollment",
      "life_event_enrollment",
      "bao_cobra_enrollment",
      "bao_care_incentives",
      "bao_exemptions",
      "bao_monthly_hours",
      "bao_monthly_hours_correction",
      "btu_worker_import",
    ];

    const ambiguous: string[] = [];
    for (const path of browserPaths) {
      const types = path.startsWith("/wizards/") ? wizardTypes : [null];
      for (const wizardType of types) {
        for (const audience of HELP_AUDIENCE_PRECEDENCE) {
          const { resolved } = resolvePageHelp({
            path,
            audience,
            context: { wizardType },
            systemEntries: all as any,
          });
          if (resolved.ambiguous) {
            ambiguous.push(`${path} [${audience}, wizardType=${wizardType}]: ${resolved.reason}`);
          }
        }
      }
    }
    expect(ambiguous).toEqual([]);
  });

  it("flags ambiguous ownership explicitly rather than silently picking the first/alphabetical match", () => {
    const { resolved, competing } = resolvePageHelp({
      path: "/example/tie",
      audience: "admin",
      systemEntries: [
        {
          id: "system:tie-a",
          paths: ["/example/tie"],
          summary: "First tied entry",
          details: null,
          source: "system",
          matchMode: "segment",
          audiences: ["admin"],
        },
        {
          id: "system:tie-b",
          paths: ["/example/tie"],
          summary: "Second tied entry",
          details: null,
          source: "system",
          matchMode: "segment",
          audiences: ["admin"],
        },
      ],
    });
    expect(resolved.ambiguous).toBe(true);
    expect(resolved.guide).toBeNull();
    expect(competing.every((c) => c.status === "ambiguous_tie")).toBe(true);
  });

  it("registers all core system IDs uniquely and keeps all summaries/HTML sanitized", () => {
    const registered = getAllSystemHelps();
    expect(new Set(registered.map((entry) => entry.id)).size).toBe(registered.length);
    for (const entry of registered) {
      expect(entry.id.startsWith("system:")).toBe(true);
      expect(entry.source).toBe("system");
      expect(entry.paths.length).toBeGreaterThan(0);
      expect(entry.summary).not.toMatch(/<|>|[\r\n]|^\s*#/);
      if (entry.details) {
        expect(sanitizeHtml(entry.details, "rich-document")).toBe(entry.details);
        expect(entry.details).not.toMatch(/<(?:script|iframe|img|style|form)\b|\son\w+=|javascript:/i);
      }
      for (const pattern of entry.paths) {
        expect(pattern.startsWith("/"), `${entry.id}: ${pattern}`).toBe(true);
        expect(pattern).not.toMatch(/:|\{|\}|\?|\*|\/api\//);
        expect(["%", "/%", "/config/%", "/admin/%", "/admin/plugin-configs/%"]).not.toContain(pattern);
      }
    }
  });

  it("keeps built-in patterns segment-bounded while retaining legacy LIKE matching for local rows", () => {
    expect(segmentPatternMatches("/employers/%", "/employers/123")).toBe(true);
    expect(segmentPatternMatches("/employers/%", "/employers/123/logs")).toBe(false);
    expect(segmentPatternMatches("/workers/%/hours", "/workers/example/nested/hours")).toBe(false);
    expect(segmentPatternMatches("/workers/%/hours", "/workers//hours")).toBe(false);
    expect(likePatternMatches("/workers/%/hours", "/workers/example/nested/hours")).toBe(true);

    // Near misses on representative core routes
    expect(idsFor("/employers/example/ledger/payment-methods")).toEqual([]);
    expect(idsFor("/employers/example/ledger/payment_methods")).toEqual(["system:employer-payment-methods"]);
    expect(idsFor("/config/email")).toEqual(["system:email-message-defaults"]);
    expect(idsFor("/config/postal")).toEqual(["system:postal-message-defaults"]);
    expect(idsFor("/admin/denorm")).toEqual(["system:denorm-status"]);
    expect(idsFor("/admin/denorm/example")).toEqual(["system:denorm-maintenance"]);
    expect(
      resolvePageHelp({
        path: "/admin/denorm/relationships",
        audience: "admin",
        systemEntries: getAllSystemHelps() as any,
      }).resolved.guide?.id,
    ).toBe("system:denorm-relationships");
  });

  it("keeps core wizard fallback and critical safety warnings intact", () => {
    const hours = getSystemHelp("system:bao-monthly-hours-wizard")!;
    expect(hours.wizardTypes).toEqual(["bao_monthly_hours", "bao_monthly_hours_correction"]);
    expect(hours.details).toContain("saved threshold");

    const fallback = getSystemHelp("system:shared-wizard-runner")!;
    expect(fallback.wizardFallback).toBe(true);
    expect(fallback.details).not.toContain("Verify New Workers (BAO monthly hours)");

    expect(getSystemHelp("system:worker-access-tokens")!.details).toMatch(/previously handed-out links stop working/i);
    expect(getSystemHelp("system:ledger-authorization-settings")!.details).toMatch(/not retroactively/);
  });
});
