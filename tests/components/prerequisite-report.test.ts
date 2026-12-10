import { describe, expect, it, vi } from "vitest";
import type { ComponentDefinition } from "../../shared/components";
import { checkDeclaredDependencies } from "../../shared/component-prerequisites";
import { buildPrerequisiteReport, formatPrerequisiteReport } from "../../server/services/component/prerequisite-report";

const component = (id: string, deps: string[] = [], tables: string[] = []): ComponentDefinition => ({
  id, name: id.toUpperCase(), description: "", enabledByDefault: false,
  dependsOnComponents: deps,
  ...(tables.length ? { managesSchema: true, schemaManifest: { schemaPath: "", tables } } : {}),
});
const definitions = [
  component("app", ["scan", "facility"]),
  component("scan", ["elections"]),
  component("elections", [], ["elections"]),
  component("facility", [], ["facilities"]),
  component("unrelated", [], ["unrelated"]),
];

const database = vi.hoisted(() => ({
  query: vi.fn(), release: vi.fn(), connect: vi.fn(), end: vi.fn(),
}));
vi.mock("../../server/storage/db", () => ({ pool: {
  connect: database.connect, end: database.end,
} }));

describe("saved pre-upgrade prerequisites", () => {
  it("finds disabled retained providers, transitive failures and missing declared tables", async () => {
    const report = await buildPrerequisiteReport(
      definitions, { app: true, scan: false, elections: true, facility: true },
      new Set(["facilities"]), // Scan has no tables; its prerequisite is still required.
    );
    expect(report.ready).toBe(false);
    expect(report.issues).toEqual([
      expect.objectContaining({ componentId: "elections", missingTables: ["elections"] }),
      expect.objectContaining({
        componentId: "scan", enabled: false,
        missingDependencies: [expect.objectContaining({ componentId: "elections", reason: "tables-missing" })],
      }),
      expect.objectContaining({
        componentId: "app",
        missingDependencies: [expect.objectContaining({ componentId: "scan", reason: "disabled" })],
      }),
    ]);
    expect(report.enableOrder).toEqual(["elections", "scan", "facility", "app"]);
    expect(report.disableOrder).toEqual(["app", "elections"]);
    expect(report.enableOrder).not.toContain("unrelated");
    expect(formatPrerequisiteReport(report)).toContain("BLOCKED");
  });

  it("requires disabled providers even when all retained tables are present", async () => {
    const report = await buildPrerequisiteReport(definitions,
      { app: true, scan: true, elections: false, facility: true },
      new Set(["elections", "facilities"]));
    expect(report.issues.find(issue => issue.componentId === "scan")?.missingDependencies)
      .toEqual([{ componentId: "elections", componentName: "ELECTIONS", reason: "disabled", missingTables: [] }]);
    expect(report.disableOrder).toEqual(["app", "scan"]);
  });

  it("uses defaults only for absent flags, ignores unrelated disabled schemas and dotted grouping", async () => {
    const defs = [...definitions, { ...component("no.parent"), enabledByDefault: true }];
    const report = await buildPrerequisiteReport(defs, {}, new Set());
    expect(report).toMatchObject({ ready: true, enabledCount: 1, issues: [], enableOrder: [], disableOrder: [] });
    const disabled = await buildPrerequisiteReport(defs, { "no.parent": false }, new Set());
    expect(disabled.enabledCount).toBe(0);
  });

  it("produces no changes to inputs and reports enabled components' own missing tables", async () => {
    const state = Object.freeze({ elections: true });
    const tables = new Set<string>();
    const report = await buildPrerequisiteReport(definitions, state, tables);
    expect(report.issues).toEqual([expect.objectContaining({ componentId: "elections", missingTables: ["elections"] })]);
    expect(report.disableOrder).toEqual(["elections"]);
    expect(state).toEqual({ elections: true });
    expect(tables.size).toBe(0);
  });

  it.each([null, [], "invalid", { app: "true" }])("refuses malformed saved settings: %j", async state => {
    await expect(buildPrerequisiteReport(definitions, state, new Set())).rejects.toThrow("boolean flags");
  });

  it("refuses an unknown prerequisite or dependency cycle rather than claiming readiness", async () => {
    await expect(buildPrerequisiteReport([component("app", ["unknown"])], { app: true }, new Set()))
      .rejects.toThrow("Unknown declared prerequisite");
    await expect(buildPrerequisiteReport([component("app", ["scan"]), component("scan", ["app"])],
      { app: true }, new Set())).rejects.toThrow("cycle");
  });

  it("preserves lifecycle disabled-first checks and propagates failed table reads", async () => {
    const tableExists = vi.fn().mockRejectedValue(new Error("read failed"));
    expect(await checkDeclaredDependencies(definitions[2], () => undefined, () => false, tableExists)).toEqual([]);
    expect(await checkDeclaredDependencies(definitions[1], () => definitions[2], () => false, tableExists))
      .toEqual([{ componentId: "elections", componentName: "ELECTIONS", reason: "disabled", missingTables: [] }]);
    expect(tableExists).not.toHaveBeenCalled();
    await expect(checkDeclaredDependencies(definitions[1], () => definitions[2], () => true, tableExists))
      .rejects.toThrow("read failed");
  });
});

describe("offline prerequisite snapshot safety", () => {
  it("reads settings and tables in a read-only repeatable snapshot without application initialization", async () => {
    database.query.mockReset().mockResolvedValue({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ value: { app: true } }] })
      .mockResolvedValueOnce({ rows: [{ table_name: "elections" }] });
    database.connect.mockResolvedValue({ query: database.query, release: database.release });
    const { readPrerequisiteSnapshot } = await import("../../server/storage/component-prerequisites");
    expect(await readPrerequisiteSnapshot()).toEqual({
      savedState: { app: true }, tables: new Set(["elections"]),
    });
    expect(database.query.mock.calls.map(call => call[0])).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SET LOCAL statement_timeout = '5000ms'",
      "SET LOCAL lock_timeout = '2000ms'",
      "SELECT value FROM variables WHERE name = $1",
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
      "COMMIT",
    ]);
    expect(database.release).toHaveBeenCalled();
  });

  it("rolls back and releases the connection when a read fails, never claiming an empty healthy state", async () => {
    database.query.mockReset().mockResolvedValue({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error("database unavailable"));
    database.connect.mockResolvedValue({ query: database.query, release: database.release });
    const { readPrerequisiteSnapshot } = await import("../../server/storage/component-prerequisites");
    await expect(readPrerequisiteSnapshot()).rejects.toThrow("database unavailable");
    expect(database.query).toHaveBeenLastCalledWith("ROLLBACK");
    expect(database.release).toHaveBeenCalled();
  });
});
