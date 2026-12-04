import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ version: 0, order: [] as string[] }));
vi.mock("../../server/storage", () => ({ storage: { variables: {
  getByName: async () => ({ id: "version", value: state.version }),
  update: async (_id: string, value: { value: number }) => {
    state.order.push(`stamp:${value.value}`);
    state.version = value.value;
  },
} } }));
vi.mock("../../server/logger", () => ({ logger: {
  info: vi.fn(), debug: vi.fn(), error: vi.fn(),
} }));

beforeEach(() => {
  vi.resetModules();
  state.version = 0;
  state.order = [];
});

it("finishes installed-source extensions before stamping and running the next version", async () => {
  const { registerMigration, registerMigrationExtension, runMigrations } =
    await import("../../server/services/boot/migration-runner");
  registerMigration({ version: 1, name: "host", description: "host", up: async () => { state.order.push("host"); } });
  registerMigration({ version: 2, name: "consumer", description: "consumer", up: async () => { state.order.push("consumer"); } });
  // Registration after the host must still participate in its single upgrade.
  registerMigrationExtension(1, "owned-repair", async () => { state.order.push("owned"); });
  const result = await runMigrations();
  expect(result.errors).toEqual([]);
  expect(state.order).toEqual(["host", "owned", "stamp:1", "consumer", "stamp:2"]);
});

it("leaves the version retryable and stops consumers when an extension fails", async () => {
  const { registerMigration, registerMigrationExtension, runMigrations } =
    await import("../../server/services/boot/migration-runner");
  registerMigration({ version: 1, name: "host", description: "host", up: async () => { state.order.push("host"); } });
  registerMigration({ version: 2, name: "consumer", description: "consumer", up: async () => { state.order.push("consumer"); } });
  let fail = true;
  registerMigrationExtension(1, "owned-repair", async () => {
    if (fail) throw new Error("owned upgrade failed");
    state.order.push("owned");
  });
  expect((await runMigrations()).failed?.name).toBe("host");
  expect(state.version).toBe(0);
  expect(state.order).toEqual(["host"]);
  fail = false;
  expect((await runMigrations()).errors).toEqual([]);
  expect(state.version).toBe(2);
  expect(state.order).toEqual(["host", "host", "owned", "stamp:1", "consumer", "stamp:2"]);
});
