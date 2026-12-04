// One-off migration and feature-boundary verification; deliberately not tracked.
import { beforeEach, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  client: { query: vi.fn() },
  types: [] as Array<{ id: string; name: string; siriusId: string; validator: string | null; data: unknown }>,
  statements: [] as string[],
  params: [] as unknown[][],
  idRows: [] as unknown[][],
}));
vi.mock("../../server/storage/db", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { db: drizzle(f.client as any), pool: {} };
});
vi.mock("../../server/db", async () => ({
  db: (await import("../../server/storage/db")).db,
}));
vi.mock("../../server/services/boot/migration-runner", () => ({ registerMigration: () => {} }));
vi.mock("../../server/logger", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import migration from "../../scripts/migrate/core/1136_alternate_tax_id_type";
import { createWorkerIdStorage } from "../../server/storage/workers/ids";
import { ALTERNATE_TAX_ID, ALTERNATE_TAX_NAME } from "../../shared/utils/worker-tax-identity";

const canonical = () => ({
  id: ALTERNATE_TAX_ID, name: ALTERNATE_TAX_NAME, siriusId: ALTERNATE_TAX_ID,
  validator: null, data: { showOnLists: false },
});
const ids = createWorkerIdStorage();

beforeEach(() => {
  f.types = [];
  f.statements = [];
  f.params = [];
  f.idRows = [];
  f.client.query.mockImplementation(async (config: string | { text: string }, params: unknown[] = []) => {
    const text = typeof config === "string" ? config : config.text;
    f.statements.push(text);
    f.params.push(params);
    if (text.startsWith("select") && text.includes('from "options_worker_id_type"')) {
      if (text.includes('"validator" is null')) {
        const rows = f.types.filter(type => type.id === params[0] && type.siriusId === params[1]
          && type.name === params[2] && type.validator === null);
        return { rows: rows.map(type => [type.id]) };
      }
      return { rows: f.types.map(type => [type.id, type.name, type.siriusId, 0, type.validator, type.data]) };
    }
    if (text.startsWith('insert into "options_worker_id_type"')) {
      expect(params).toContain(ALTERNATE_TAX_ID);
      expect(params).toContain(ALTERNATE_TAX_NAME);
      expect(params).toContain(JSON.stringify({ showOnLists: false }));
      f.types.push(canonical());
      return { rows: [] };
    }
    if (text.includes('from "worker_ids"')) return { rows: f.idRows };
    if (text.startsWith('insert into "worker_ids"')) return { rows: [["id", "worker", params[1], params[2]]] };
    return { rows: [] };
  });
});

describe("normal reference-data migration", () => {
  it("creates the row once and is idempotent", async () => {
    await migration.up();
    await migration.up();
    expect(f.types).toEqual([canonical()]);
    expect(f.statements.filter(sql => sql.startsWith('insert into "options_worker_id_type"'))).toHaveLength(1);
  });
  it("does not rewrite an already provisioned row", async () => {
    f.types = [{ ...canonical(), data: { custom: true } }];
    await migration.up();
    expect(f.types[0].data).toEqual({ custom: true });
    expect(f.statements.some(sql => /^(insert|update|delete)/.test(sql))).toBe(false);
  });
  it.each([
    { id: "unrelated" }, { siriusId: "wrong-key" },
    { name: "Renamed" }, { validator: "custom-validator" },
  ])("refuses a conflicting definition %j without modifying it", async patch => {
    f.types = [{ ...canonical(), ...patch }];
    await expect(migration.up()).rejects.toThrow("conflicts with an existing definition");
    expect(f.statements.at(-1)).toBe("rollback");
    expect(f.statements.some(sql => /^(insert|update|delete)/.test(sql))).toBe(false);
  });
});

describe("read-only feature prerequisites", () => {
  it("looks up an alternate ID without writes when configured", async () => {
    f.types = [canonical()];
    await ids.getWorkerIdByTypeAndValue(ALTERNATE_TAX_ID, "T123456");
    expect(f.statements.length).toBe(2);
    expect(f.statements.every(sql => sql.startsWith("select"))).toBe(true);
  });
  it.each(["missing", "invalid"])("rejects a %s definition with a clear lookup error and no repair", async kind => {
    if (kind === "invalid") f.types = [{ ...canonical(), validator: "custom" }];
    await expect(ids.getWorkerIdByTypeAndValue(ALTERNATE_TAX_ID, "T123456"))
      .rejects.toThrow("configuration is missing or invalid");
    expect(f.statements).toHaveLength(1);
    expect(f.statements[0]).toMatch(/^select/);
  });
  it("preserves the configuration error on create rather than a duplicate-ID message", async () => {
    await expect(ids.createWorkerId({ workerId: "worker", typeId: ALTERNATE_TAX_ID, value: "T123456" }))
      .rejects.toThrow("apply database migrations or correct the worker ID type");
    expect(f.statements.some(sql => sql.startsWith("insert"))).toBe(false);
    expect(f.statements.at(-1)).toBe("rollback");
  });
  it("preserves the configuration error on edit without writing", async () => {
    f.idRows = [["id", "worker", ALTERNATE_TAX_ID, "T123456"]];
    await expect(ids.updateWorkerId("id", { value: "T654321" }))
      .rejects.toThrow("configuration is missing or invalid");
    expect(f.statements.some(sql => sql.startsWith("update"))).toBe(false);
  });
  it("leaves ordinary ID operations independent of alternate configuration", async () => {
    await ids.getWorkerIdByTypeAndValue("payroll", "123");
    await ids.createWorkerId({ workerId: "worker", typeId: "payroll", value: "123" });
    expect(f.statements.some(sql => sql.includes("options_worker_id_type"))).toBe(false);
  });
});
