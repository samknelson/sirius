/**
 * Bounded, read-only verification. Does not change component settings or data.
 * Run: npx tsx scripts/oneoffs/verify-event-ledger-boundary.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { conditionalDomainHelp } from "../../server/help/system/conditional-domains";
import { messagingConfigurationHelp } from "../../server/help/system/messaging-configuration";
import { likePatternMatches } from "../../server/help/path-match";
import { sanitizeHtml } from "../../shared/utils/html";

// These are centrally registered core components, not removable directories.
// Prove each integration entry point compiles without resolving the other
// owner's source. Shared host dependencies are external, not absence-tested.
for (const [entry, forbidden] of [
  ["server/modules/events.ts", /ledger/],
  ["server/plugins/ledger/charge/listener.ts", /(?:modules|storage)\/events(?:$|\/)/],
] as const) {
  await build({
    entryPoints: [entry], bundle: true, platform: "node", format: "esm", write: false,
    plugins: [{
      name: "deny-other-owner",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, args => {
          if (args.kind === "entry-point") return;
          assert(!forbidden.test(args.path), `${entry} requires ${args.path}`);
          return { path: args.path, external: true };
        });
      },
    }],
  });
  console.log(`PASS entry-point source boundary: ${entry}`);
}

const events = readFileSync("server/modules/events.ts", "utf8");
assert(!events.includes("executeChargePlugins"));
assert.equal(events.match(/await eventBus.emit\(EventType.PARTICIPANT_SAVED/g)?.length, 1);
assert.equal(events.match(/void emitParticipantSaved\(/g)?.length, 6);
const startup = readFileSync("server/app-init.ts", "utf8");
assert(startup.includes("registerChargePluginKind();"));
const kind = readFileSync("server/plugins/ledger/charge/index.ts", "utf8");
assert(kind.includes("registerParticipantChargeListener();"));
assert(!startup.includes("registerChargePluginListeners();"));
console.log("PASS all six save paths share one publisher; startup activates only the participation consumer");

for (const [entry, positive, negative] of [
  [conditionalDomainHelp.find(h => h.id === "system:event-management")!,
    ["/events", "/events/new", "/events/example/roster", "/config/event-types"],
    ["/workers", "/config/event-types-extra", "/admin/plugin-configs/charge"]],
  [messagingConfigurationHelp.find(h => h.id === "system:charge-plugin-configuration")!,
    ["/admin/plugin-configs/charge"],
    ["/admin/plugin-configs/charge/", "/admin/plugin-configs/event-notifier", "/workers"]],
] as const) {
  assert(entry);
  for (const path of positive) assert(entry.paths.some(p => likePatternMatches(p, path)));
  for (const path of negative) assert(!entry.paths.some(p => likePatternMatches(p, path)));
  assert.equal(sanitizeHtml(entry.details!, "rich-document").replace(/\s+/g, " ").trim(),
    entry.details!.replace(/\s+/g, " ").trim());
  console.log(`PASS help paths and sanitizer: ${entry.id}`);
}
