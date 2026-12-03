import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, getTableName, sql } from "drizzle-orm";
import { wizards, wizardReportData, wizardEmployerMonthly } from "@shared/schema";
import type { WizardPlugin } from "../../server/plugins/wizards/types";

const state = vi.hoisted(() => ({ enabled: true, plugins: [] as WizardPlugin[] }));
vi.mock("../../server/services/component/cache", () => ({
  isComponentEnabledSync: () => state.enabled,
}));
vi.mock("../../server/plugins/wizards/registry", () => ({
  wizardPluginRegistry: {
    list: () => state.plugins,
    get: (id: string) => state.plugins.find(plugin => plugin.id === id),
    isEnabledSync: () => state.enabled,
  },
}));

import { db, pool } from "../../server/storage/db";
import { getClient, runInTransaction } from "../../server/storage/transaction-context";
import { createWizardStorage } from "../../server/storage/wizards";
import { getWizardMutationRefusal } from "../../server/plugins/wizards/mutation-policy";

const schema = `wizard_policy_${randomUUID().replaceAll("-", "")}`;
const store = createWizardStorage(); // Deliberately unwrapped: no public audit or metadata writes.
const plugin: WizardPlugin = {
  id: "example_upload", name: "Example upload", description: "Isolated policy fixture", steps: [],
  mutationPolicy: {
    component: "example.owner",
    predicate: () => sql`NOT coalesce((${wizards.data}->>'protected')::boolean, false)`,
    refusal: ({ wizard }) => (wizard.data as any)?.protected ? "Fixture is protected" : null,
    validateInput(data) {
      if ((data as any)?.ownerOnly) throw new Error("Owner namespace is not writable");
    },
  },
};

async function within<T>(work: () => Promise<T>, applicationName = "wizard-policy-test"): Promise<T> {
  return runInTransaction(async () => {
    await getClient().execute(sql`SELECT set_config('search_path', ${`${schema},public`}, true),
      set_config('application_name', ${applicationName}, true)`);
    return work();
  });
}
const create = (type = plugin.id, data: Record<string, unknown> = { protected: true }) =>
  within(() => store.create({ type, status: "draft", data }));
const deferred = () => {
  let resolve!: () => void;
  return { promise: new Promise<void>(done => { resolve = done; }), resolve: () => resolve() };
};

beforeAll(async () => {
  await db.execute(sql`CREATE SCHEMA ${sql.identifier(schema)}`);
  for (const table of [wizards, wizardReportData, wizardEmployerMonthly]) {
    const name = sql.identifier(getTableName(table));
    await db.execute(sql`CREATE TABLE ${sql.identifier(schema)}.${name} (LIKE public.${name} INCLUDING ALL)`);
  }
});
beforeEach(() => { state.enabled = true; state.plugins = [plugin]; });
afterAll(async () => {
  try { await db.execute(sql`DROP SCHEMA IF EXISTS ${sql.identifier(schema)} CASCADE`); }
  finally { await pool.end(); }
});

describe("component-owned wizard mutation policies", () => {
  it("applies extra predicates to each mutation and only to their declared wizard type", async () => {
    const row = await create();
    expect(await getWizardMutationRefusal(row, "delete")).toBe("Fixture is protected");
    await expect(create(plugin.id, { ownerOnly: true })).rejects.toThrow("Owner namespace is not writable");
    expect(await within(() => store.update(row.id, { currentStep: "review" }))).toBeUndefined();
    expect(await within(() => store.mergeData(row.id, { checkpoint: true }))).toBeUndefined();
    expect(await within(() => store.writeStepProgress(row.id, "validate", "run", { status: "in_progress" }, true))).toBeUndefined();
    expect(await within(() => store.update(row.id, { status: "deleting" }))).toBeUndefined();
    expect(await within(() => store.delete(row.id))).toBe(false);
    const other = await create("different_upload");
    expect(await within(() => store.update(other.id, { currentStep: "review" }))).toBeDefined();
    expect(await within(() => store.delete(other.id))).toBe(true);
  });

  it.each(["disabled", "removed"] as const)("drops only the owner's rules when %s", async mode => {
    const row = await create();
    if (mode === "disabled") state.enabled = false;
    else state.plugins = [];
    expect(await getWizardMutationRefusal(row, "delete")).toBeNull();
    expect(await create(plugin.id, { ownerOnly: true })).toBeDefined();
    expect(await within(() => store.update(row.id, { currentStep: "review" }))).toBeDefined();
    expect(await within(() => store.mergeData(row.id, { checkpoint: true }))).toBeDefined();
    expect(await within(() => store.writeStepProgress(row.id, "validate", "run", { status: "in_progress" }, true))).toBeDefined();
    // Core's type-identity and deleting-state rules are independent of that owner.
    expect(await within(() => store.update(row.id, { type: "different_upload" }))).toBeUndefined();
    expect(await within(() => store.update(row.id, { status: "deleting" }))).toBeDefined();
    expect(await within(() => store.mergeData(row.id, { checkpoint: false }))).toBeUndefined();
    expect(await within(() => store.writeStepProgress(row.id, "validate", "run", { status: "completed" }))).toBeUndefined();
    expect(await within(() => store.delete(row.id))).toBe(true);
  });

  it("rechecks the predicate after a concurrent admission releases the stored row", async () => {
    const row = await create(plugin.id, { protected: false });
    const locked = deferred(), release = deferred();
    const applicationName = `wizard_policy_wait_${randomUUID()}`;
    const admission = within(async () => {
      await getClient().update(wizards).set({ data: { protected: true } }).where(eq(wizards.id, row.id));
      locked.resolve();
      await release.promise;
    });
    let pending: Promise<unknown> | undefined;
    try {
      await Promise.race([locked.promise, admission.then(() => { throw new Error("Admission did not hold the row"); })]);
      pending = within(() => store.update(row.id, { data: { replaced: true } }), applicationName);
      let blocked = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        const result = await db.execute(sql`SELECT EXISTS(
          SELECT 1 FROM pg_stat_activity WHERE application_name = ${applicationName} AND wait_event_type = 'Lock'
        ) AS blocked`);
        if (result.rows[0]?.blocked) { blocked = true; break; }
        await new Promise(done => setTimeout(done, 10));
      }
      expect(blocked).toBe(true);
      release.resolve();
      await admission;
      expect(await pending).toBeUndefined();
      expect((await within(() => store.getById(row.id)))?.data).toEqual({ protected: true });
    } finally {
      release.resolve();
      await Promise.allSettled([admission, pending]);
    }
  });
});
