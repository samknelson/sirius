import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  execute: vi.fn(),
  transaction: vi.fn(),
  oldColorColumnExists: true,
  legacyColors: [{ color: "#112233" }, { color: "#ABCDEF" }],
}));

vi.mock("../../../../server/db", () => ({
  db: {
    transaction: state.transaction,
    execute: state.execute,
  },
}));
vi.mock("../../../../server/services/boot/migration-runner", () => ({
  registerMigration: vi.fn(),
}));

import migration from "../../scripts/migrate/core/1207_normalize_trust_benefit_colors";

describe("normalize trust benefit colors migration", () => {
  beforeEach(() => {
    state.execute.mockReset();
    state.transaction.mockReset();
    state.oldColorColumnExists = true;
    state.legacyColors = [{ color: "#112233" }, { color: "#ABCDEF" }];
    state.execute.mockImplementation(async () => {
      const call = state.execute.mock.calls.length;
      if (call === 1) {
        return { rows: [{ present: true }] };
      }
      if (call === 4) {
        return { rows: [{ exists: state.oldColorColumnExists }] };
      }
      if (call === 5 && state.oldColorColumnExists) {
        return { rows: state.legacyColors };
      }
      return { rows: [] };
    });
    state.transaction.mockImplementation(async (callback: (tx: { execute: typeof state.execute }) => unknown) =>
      callback({ execute: state.execute }),
    );
  });

  it("reuses each distinct legacy color and drops raw storage only after backfilling", async () => {
    await migration.up();
    expect(state.execute).toHaveBeenCalledTimes(11);
    expect(state.execute.mock.calls[5][0].queryChunks).toBeDefined();
    expect(state.execute.mock.calls[6][0].queryChunks).toBeDefined();
    // Calls 7–8 backfill references and remove the legacy column, then FK/index
    // setup follows. The whole sequence runs inside one transaction.
    expect(state.transaction).toHaveBeenCalledTimes(1);
    expect(state.execute.mock.calls[7][0].queryChunks).toBeDefined();
    expect(state.execute.mock.calls[8][0].queryChunks).toBeDefined();
  });

  it("supports databases where both earlier raw-color migrations were skipped", async () => {
    state.oldColorColumnExists = false;
    await migration.up();
    expect(state.execute).toHaveBeenCalledTimes(6);
    expect(state.transaction).toHaveBeenCalledTimes(1);
  });

  it("refuses unsupported legacy values without dropping their original column", async () => {
    state.legacyColors = [{ color: "not-a-hex-color" }];
    await expect(migration.up()).rejects.toThrow(/unsupported color value/);
    expect(state.execute).toHaveBeenCalledTimes(5);
  });
});
