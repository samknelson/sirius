import { expect, it } from "vitest";
import { storage } from "../../../../../server/storage";
import type { createWorkerEnrollmentFixture } from "./enrollment-self-service";

type ScopedPlugin = { id: string; steps: readonly { id: string }[] };

/** Run the same ownership boundary against caller-supplied wizard implementations. */
export function defineEnrollmentScopeContracts(
  plugins: ScopedPlugin[],
  { state, request, create, step, upload }: ReturnType<typeof createWorkerEnrollmentFixture>,
  prepare: (plugin: ScopedPlugin) => void,
  extraIdentityChanges: (plugin: ScopedPlugin) => Record<string, unknown>[] = () => [],
) {
  it.each(plugins)("scopes create, read, dispatch, files, and schema for $id", async plugin => {
    prepare(plugin);
    const response = await create(plugin.id, { status: "posted", currentStep: "review",
      data: { launchArguments: { workerId: "own-worker" }, signature: { type: "typed", value: "forged" },
        electionId: "forged", progress: { review: { status: "completed" } } } });
    expect(response.status, await response.clone().text()).toBe(201);
    const row = await response.json();
    expect(row.entityId).toBe("own-worker");
    expect(row.status).toBe("draft");
    expect(row.currentStep).toBe(plugin.steps[0].id);
    expect(row.data.signature).toBeUndefined();
    expect(row.data.electionId).toBeUndefined();
    expect((await request(`/api/wizards/${row.id}`)).status).toBe(200);
    expect((await request(`/api/wizard-types/${plugin.id}/launch-schema?entityId=own-worker`)).status).toBe(200);
    expect((await request(`/api/wizard-types/${plugin.id}/launch-schema?entityId=other-worker`)).status).toBe(403);
    expect((await request(`/api/wizards?type=${plugin.id}&entityId=own-worker`)).status).toBe(200);
    for (const actor of ["unlinked", "other-worker"]) {
      expect((await request(`/api/wizards/${row.id}`, "GET", undefined, actor)).status).toBe(403);
      expect((await step(row.id, "signature", { signature: { type: "typed", value: "No" } }, actor)).status).toBe(403);
      expect((await upload(row.id, "signature", actor)).status).toBe(403);
      expect((await request(`/api/wizards/${row.id}/files`, "GET", undefined, actor)).status).toBe(403);
    }
    state.rows.set(row.id, { ...row, entityId: "other-worker" });
    expect((await request(`/api/wizards/${row.id}`)).status).toBe(403);
    expect((await step(row.id, "signature", {})).status).toBe(403);
    expect(state.files.size).toBe(0);
  });
  it.each(plugins)("rejects conflicting identity, missing scope and unlinked launches for $id", async plugin => {
    prepare(plugin);
    for (const overrides of [
      { entityId: "other-worker" },
      { data: { launchArguments: { workerId: "other-worker" } } },
      { data: { workerId: "other-worker", launchArguments: { workerId: "own-worker" } } },
      { entityId: null },
    ]) expect((await create(plugin.id, overrides)).status).toBeGreaterThanOrEqual(400);
    expect((await create(plugin.id, {}, "unlinked")).status).toBe(403);
    expect(storage.wizards.create).not.toHaveBeenCalled();
  });
  it.each(plugins)("refuses scope/type/state PATCH and retains legacy staff access for $id", async plugin => {
    prepare(plugin);
    const row = await (await create(plugin.id)).json();
    for (const changes of [{ entityId: "other-worker" }, { type: "worker_ratings_import" },
      { data: { workerId: "other-worker" } }, { status: "posted" }, { currentStep: "review" },
      { data: { signature: { type: "typed", value: "forged" }, benefitIds: ["forged"] } }]) {
      expect((await request(`/api/wizards/${row.id}`, "PATCH", changes)).status).toBe(400);
    }
    state.rows.set(row.id, { ...row, entityId: null });
    expect((await request(`/api/wizards/${row.id}`)).status).toBe(403);
    expect((await request(`/api/wizards/${row.id}`, "GET", undefined, "staff")).status).toBe(200);
    expect((await step(row.id, "signature", { signature: { type: "typed", value: "Staff" } }, "staff")).status).toBe(200);
  });
  it.each(plugins)("rejects persisted launch/data identity conflicts for $id", async plugin => {
    prepare(plugin);
    const row = await (await create(plugin.id)).json();
    for (const changed of [{ workerId: "other-worker" },
      { launchArguments: { workerId: "other-worker" } }, ...extraIdentityChanges(plugin)]) {
      state.rows.set(row.id, { ...row, data: { ...row.data, ...changed } });
      for (const actor of ["worker", "staff", "admin"]) {
        expect((await request(`/api/wizards/${row.id}`, "GET", undefined, actor)).status).toBe(403);
        expect((await upload(row.id, "signature", actor)).status).toBe(403);
        expect((await step(row.id, "signature", { signature: { type: "typed", value: "No" } }, actor)).status).toBe(403);
      }
    }
  });
}
