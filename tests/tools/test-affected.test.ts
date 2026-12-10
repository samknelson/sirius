import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { dependencySpecifiers, supplementSelection, type Changes, type ComponentSnapshot } from "../../scripts/tools/test-affected-selection";
import { describeResourceEvidence, type Evidence } from "../../scripts/tools/test-affected-resources";

const changes = (paths: string[], extra: Partial<Changes> = {}): Changes => ({
  paths, removed: [], removedEdges: [], declarations: [], componentChanges: [], ...extra,
});

describe("affected-test resource evidence", () => {
  const source = 'describe.skipIf(process.env.BALANCE_HISTORY_PG !== "1"); pdftotext';
  const evidence: Evidence = {
    path: "example.test.ts",
    sourceSha256: createHash("sha256").update(source).digest("hex"),
    resources: ["disposable-postgres", "chromium", "database-reference-review-isolation"],
    environmentFlagNames: [], fixtureEnvironmentFlagNames: [],
    currentMeasurements: { audit: { state: "failed" } },
  };
  it("reports disabled opt-ins and missing tools without treating them as passes", () => {
    const notes = describeResourceEvidence(source, evidence, {}, () => false);
    expect(notes).toContain("DISABLED opt-in: BALANCE_HISTORY_PG; guarded cases will not verify behavior");
    expect(notes).toContain("UNAVAILABLE executable: initdb");
    expect(notes).toContain("UNAVAILABLE executable: pdftotext");
    expect(notes.some(note => note.startsWith("HISTORICAL audit failure"))).toBe(true);
    expect(notes.some(note => note.includes("Chromium launch availability unproven"))).toBe(true);
    expect(notes.some(note => note.includes("database isolation unavailable"))).toBe(true);
  });
  it("labels changed evidence unknown and stale, while still detecting current direct flags", () => {
    const notes = describeResourceEvidence(`${source}\n// edit`, evidence, { BALANCE_HISTORY_PG: "1" }, () => true);
    expect(notes.some(note => note.startsWith("UNKNOWN"))).toBe(true);
    expect(notes.some(note => note.startsWith("STALE"))).toBe(true);
    expect(notes.some(note => note.startsWith("OPT-IN enabled"))).toBe(true);
    expect(notes.some(note => note.startsWith("UNAVAILABLE") || note.startsWith("DISABLED"))).toBe(false);
  });
});

// Silent false negatives in the selector aren't caught by typecheck or lint.
// Synthetic sources exercise decisions without fixtures, servers, or databases.
const sources: Record<string, string> = {
  "tests/help/workflow-coverage.test.ts": 'readFileSync("docs/audits/help-coverage/in-app-help-backfill-coverage.md"); readdirSync("components")',
  "tests/ledger/payment-attachment-ui.test.tsx": 'readFileSync("client/src/components/ledger/PaymentForm.tsx")',
  "tests/comm/letter-svg.test.ts": 'readFileSync(new URL("./fixtures/logo.svg", import.meta.url))',
  "components/a/tests/reader.test.ts": 'readFileSync(dynamicPath)',
  "components/a.child/tests/reader.test.ts": 'readFileSync(dynamicPath)',
  "tests/unrelated/logic.test.ts": "expect(calculate(1)).toBe(2)",
};
const tests = Object.keys(sources);
const plan = (input: Changes) => supplementSelection(input, tests, file => sources[file]);

describe("affected-test filesystem and discovery supplementation", () => {
  it("compares multiline static, re-export, dynamic, and require edges, not export bodies", () => {
    const edges = dependencySpecifiers("source.ts", `
      import {
        value,
      } from "./old";
      export { thing } from "./reexport";
      const lazy = import("./dynamic");
      const cjs = require("./cjs");
      export const label = "ordinary body";
    `);
    expect([...edges]).toEqual(["./old", "./reexport", "./dynamic", "./cjs"]);
    expect([...dependencySpecifiers("source.ts", 'export const value = 2;')]).toEqual([]);
  });
  it("selects prose readers and new component route contributions without imports", () => {
    for (const path of [
      "docs/audits/help-coverage/in-app-help-backfill-coverage.md",
      "components/new.member/client/src/contributions.tsx",
    ]) {
      const result = plan(changes([path]));
      expect(result.fullReasons).toEqual([]);
      expect(result.reasons.has("tests/help/workflow-coverage.test.ts")).toBe(true);
      expect(result.reasons.has("tests/unrelated/logic.test.ts")).toBe(false);
    }
  });

  it("includes source-wiring readers and relative URL assets", () => {
    expect(plan(changes(["client/src/components/ledger/PaymentForm.tsx"])).reasons
      .has("tests/ledger/payment-attachment-ui.test.tsx")).toBe(true);
    expect(plan(changes(["tests/comm/fixtures/logo.svg"])).reasons
      .has("tests/comm/letter-svg.test.ts")).toBe(true);
  });

  it("contains ordinary owner changes without deriving dotted ancestry", () => {
    const result = plan(changes(["components/a/server/calculation.ts"]));
    expect(result.fullReasons).toEqual([]);
    expect([...result.reasons.keys()]).toEqual(["components/a/tests/reader.test.ts"]);
  });

  it("directly includes new test files even without a graph edge", () => {
    expect(plan(changes(["tests/unrelated/logic.test.ts"])).reasons
      .get("tests/unrelated/logic.test.ts")).toContain("changed test file (including staged/untracked)");
  });

  it.each([
    changes(["old.ts"], { removed: ["old.ts"] }),
    changes(["consumer.ts"], { removedEdges: ["consumer.ts"] }),
    changes(["components/a/old-definition.ts"], { declarations: ["components/a/old-definition.ts"] }),
    changes(["components/new/component.json"], { componentChanges: ["added new"] }),
    changes(["components/old/component.json"], { componentChanges: ["removed old"] }),
    changes(["vitest.wizard-isolated.config.ts"]),
    changes(["shared/schema.ts"]),
    changes(["scripts/optional-components.ts"]),
    changes(["tests/helpers/fixture.ts"]),
  ])("broadens uncertain old edges and discovery/runner inputs: %j", input => {
    expect(plan(input).fullReasons.length).toBeGreaterThan(0);
  });

  it("leaves unrelated audit prose and ordinary calculations to Vitest", () => {
    for (const paths of [[], ["docs/audits/notes.md"], ["server/calculation.ts"]]) {
      const result = plan(changes(paths));
      expect(result.fullReasons).toEqual([]);
      expect(result.reasons.size).toBe(0);
    }
  });
});

describe("affected-test provider-EDI declaration contracts", () => {
  const definition = (id: string, dependencies: string[]) =>
    `export const component = { id: "${id}", dependsOnComponents: ${JSON.stringify(dependencies)}, name: "Example" };`;
  const snapshot = (edges: Record<string, string[]>): ComponentSnapshot => ({
    dependencies: edges,
    definitions: Object.fromEntries(Object.entries(edges).map(([id, dependencies]) => [id, {
      file: `components/${id}/shared/component.ts`, source: definition(id, dependencies),
    }])),
  });
  const base = snapshot({
    "trust.providers.edi": [], provider: ["trust.providers.edi"], consumer: ["provider"],
    "old.consumer": ["provider"], unrelated: [], "provider.child": [],
  });
  const current = snapshot({
    ...base.dependencies, provider: [], "old.consumer": [], consumer: ["provider"],
  });
  const file = "components/provider/shared/component.ts";
  const fixtures: Record<string, string> = {
    "components/trust.providers.edi/tests/edi/provider-edi-conformance.test.ts":
      'import { describeProviderConformance } from "./fixtures/conformance";',
    "components/provider/tests/conformance.test.ts":
      'import { describeProviderConformance } from "../../trust.providers.edi/tests/edi/fixtures/conformance";',
    "components/consumer/tests/behavior.test.ts": "calculate()",
    "components/old.consumer/tests/behavior.test.ts": "calculate()",
    "components/provider.child/tests/behavior.test.ts": "calculate()",
    "components/unrelated/tests/behavior.test.ts": "calculate()",
    "tests/components/dynamic.test.ts": "readdirSync(variablePath)",
    "tests/components/indirect-reader.test.ts": 'import { discoverOptionalComponents as discover } from "../../scripts/optional-components"; discover()',
    "tests/components/variable-read.test.ts": "readFileSync(variablePath)",
    "tests/unrelated/logic.test.ts": "calculate()",
  };
  const input = (extra: Partial<Changes> = {}) => changes([file], {
    declarations: [file], components: { base, current }, ...extra,
  });
  const select = (value = input()) => supplementSelection(value, Object.keys(fixtures), file => fixtures[file]);

  it("keeps old and current reverse-transitive consumers and shared contracts without dotted ancestry", () => {
    const result = select();
    expect(result.fullReasons).toEqual([]);
    expect([...result.reasons.keys()].sort()).toEqual([
      "components/trust.providers.edi/tests/edi/provider-edi-conformance.test.ts",
      "components/provider/tests/conformance.test.ts",
      "components/consumer/tests/behavior.test.ts",
      "components/old.consumer/tests/behavior.test.ts",
      "tests/components/dynamic.test.ts",
      "tests/components/indirect-reader.test.ts",
      "tests/components/variable-read.test.ts",
    ].sort());
  });

  it("includes newly declared reverse consumers as well as the old graph", () => {
    const next = snapshot({ ...current.dependencies, unrelated: ["provider"] });
    expect(select(input({ components: { base, current: next } })).reasons
      .has("components/unrelated/tests/behavior.test.ts")).toBe(true);
  });

  it("retains the EDI host's entire owned suite when its own declaration changes", () => {
    const hostFile = "components/trust.providers.edi/shared/component.ts";
    const next = snapshot({ ...base.dependencies, "trust.providers.edi": ["unrelated"] });
    const result = select(input({
      paths: [hostFile], declarations: [hostFile], components: { base, current: next },
    }));
    expect(result.fullReasons).toEqual([]);
    expect(result.reasons.has("components/consumer/tests/behavior.test.ts")).toBe(true);
    expect(result.reasons.has("components/unrelated/tests/behavior.test.ts")).toBe(false);
  });

  it.each(["name", "spread", "computed", "missing", "manifest", "core", "outside", "moved"])(
    "keeps unsupported declaration changes broad: %s", kind => {
      const next = snapshot(current.dependencies);
      let changed = file;
      const declaration = next.definitions.provider;
      if (kind === "name") declaration.source = declaration.source.replace('"Example"', '"Changed"');
      if (kind === "spread") declaration.source = declaration.source.replace('id:', '...extra, id:');
      if (kind === "computed") declaration.source = declaration.source.replace('name:', '["name"]:');
      if (kind === "missing") declaration.source = declaration.source.replace('dependsOnComponents: [], ', '');
      if (kind === "manifest") changed = "components/provider/component.json";
      if (kind === "core") changed = "shared/components.ts";
      if (kind === "outside") changed = "components/unrelated/shared/component.ts";
      if (kind === "moved") declaration.file = "components/provider/new.ts";
      const result = select(input({
        paths: [changed], declarations: [changed], components: { base, current: next },
      }));
      expect(result.fullReasons.length).toBeGreaterThan(0);
    },
  );

  it("never suppresses full fallback for additions, removals, old import edges or broad inputs", () => {
    for (const extra of [
      { componentChanges: ["added another"] }, { componentChanges: ["removed another"] },
      { removed: ["old.ts"] }, { removedEdges: [file] }, { paths: [file, "shared/schema.ts"] },
    ]) expect(select(input(extra)).fullReasons.length).toBeGreaterThan(0);
    const next = snapshot({ ...current.dependencies, added: [] });
    expect(select(input({ components: { base, current: next } })).fullReasons.length).toBeGreaterThan(0);
  });

  it("refuses unresolved old dependencies and cycles even when current discovery succeeds", () => {
    for (const edges of [
      { ...base.dependencies, provider: ["gone"] },
      { ...base.dependencies, provider: ["consumer"] },
    ]) expect(() => select(input({ components: { base: snapshot(edges), current } }))).toThrow(/Unresolved|Cyclic/);
  });
});
