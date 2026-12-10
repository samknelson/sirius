import { electionStorage } from "./election-storage";
import { expect, it } from "vitest";
import { storage } from "../../../../../server/storage";
import { computeDefaultEffectiveDate } from "../../../server/plugins/wizards/enrollment/foundation";
import type { createWorkerEnrollmentFixture } from "./enrollment-self-service";

type RegularPlugin = { id: string; steps: readonly { id: string }[] };

/** The shared relationship rules must hold for every regular enrollment implementation. */
export function defineEnrollmentDependentContracts(
  plugins: RegularPlugin[],
  { state, request, create, step, upload }: ReturnType<typeof createWorkerEnrollmentFixture>,
  prepare: (plugin: RegularPlugin) => void,
  effectiveDate: (plugin: RegularPlugin) => string = () => computeDefaultEffectiveDate(),
) {
  it.each(plugins)("refuses disabled relationship submissions before any mutation for $id, while retaining staff", async plugin => {
    prepare(plugin);
    const row = await (await create(plugin.id)).json();
    if (plugin.steps.some(step => step.id === "event_type")) await step(row.id, "event_type", { eventType: "marriage" });
    const documentFileId = (await (await upload(row.id, "dependents")).json()).data.pendingDocument.fileId;
    state.relationData = { availableToWorkersInElectionWizards: false };
    for (const matched of [true, false]) {
      state.matched = matched;
      const response = await step(row.id, "dependents", { action: "add", ssn: "123-45-6789",
        birthDate: "1990-01-01", given: "Fictional", family: "Dependent",
        relationTypeId: "spouse", documentFileId, gender: "forged" });
      expect(response.status).toBe(400);
      expect(await response.text()).toContain("staff-only");
      for (const method of ["createWorker", "updateWorkerSSN", "updateWorkerContactBirthDate",
        "updateWorkerContactGender"] as const) expect(storage.workers[method]).not.toHaveBeenCalled();
      expect(storage.workerRelations.create).not.toHaveBeenCalled();
      expect(state.rows.get(row.id).data.dependents ?? []).toEqual([]);
    }
    const response = await step(row.id, "dependents", { action: "add", ssn: "123-45-6789",
      birthDate: "1990-01-01", given: "Fictional", family: "Dependent",
      relationTypeId: "spouse", documentFileId }, "staff");
    expect(response.status, await response.clone().text()).toBe(200);
    expect(storage.workerRelations.create).toHaveBeenCalled();
  });
  it.each(plugins)("lets unlinked staff complete $id on behalf of another worker", async plugin => {
    prepare(plugin);
    state.related = false;
    const response = await create(plugin.id, {
      entityId: "other-worker", data: { launchArguments: { workerId: "other-worker" } },
    }, "staff");
    expect(response.status, await response.clone().text()).toBe(201);
    const row = await response.json();
    expect(row.entityId).toBe("other-worker");
    expect(row.data.workerId).toBe("other-worker");
    expect((await request(`/api/wizards/${row.id}`, "GET", undefined, "staff")).status).toBe(200);
    expect((await request(`/api/wizards/${row.id}`)).status).toBe(403);
    const submit = (name: string, input: any) => step(row.id, name, input, "staff");
    if (plugin.steps.some(step => step.id === "event_type")) {
      expect((await submit("event_type", { eventType: "marriage" })).status).toBe(200);
      const uploaded = await upload(row.id, "dependents", "staff");
      expect(uploaded.status).toBe(200);
      const evidence = (await uploaded.json()).data.pendingDocument.fileId;
      expect((await submit("dependents", { action: "add", ssn: "123-45-6789", birthDate: "1990-01-01",
        relationTypeId: "spouse", documentFileId: evidence })).status).toBe(200);
    } else {
      expect((await submit("employer_policy", { employerId: "employer" })).status).toBe(200);
      expect((await submit("benefits", { benefitIds: ["medical"] })).status).toBe(200);
    }
    expect((await submit("effective_date", { startYmd: effectiveDate(plugin) })).status).toBe(200);
    expect((await submit("signature", { signature: { type: "typed", value: "Fictional Worker" } })).status).toBe(200);
    const posted = await submit("review", { action: "post" });
    expect(posted.status, await posted.clone().text()).toBe(200);
    expect(electionStorage().create).toHaveBeenCalledWith("other-worker", expect.anything());
  });
  it.each(plugins)("refuses to disclose, link or modify an unrelated matched person through $id", async plugin => {
    prepare(plugin);
    state.related = false;
    const row = await (await create(plugin.id)).json();
    if (plugin.steps.some(step => step.id === "event_type")) {
      expect((await step(row.id, "event_type", { eventType: "marriage" })).status).toBe(200);
    }
    const lookup = await step(row.id, "dependents", { action: "lookup", ssn: "123-45-6789", birthDate: "1990-01-01" });
    expect(lookup.status).toBe(200);
    const lookupData = (await lookup.json()).data.dependentLookup;
    expect(lookupData).toMatchObject({ status: "requires_staff" });
    for (const key of ["workerId", "name", "genderCalc"]) expect(lookupData).not.toHaveProperty(key);
    const documentFileId = (await (await upload(row.id, "dependents")).json()).data.pendingDocument.fileId;
    const added = await step(row.id, "dependents", { action: "add", ssn: "123-45-6789",
      birthDate: "1990-01-01", relationTypeId: "spouse", gender: "forged-gender", documentFileId });
    expect(added.status).toBeGreaterThanOrEqual(400);
    const response = await added.text();
    expect(response).not.toContain("Private Name");
    expect(response).not.toContain('"workerId":"dependent"');
    for (const method of ["updateWorkerContactGender", "createWorker", "updateWorkerSSN", "updateWorkerContactBirthDate"] as const) {
      expect(storage.workers[method]).not.toHaveBeenCalled();
    }
    expect(storage.workerRelations.create).not.toHaveBeenCalled();
    expect(state.rows.get(row.id).data.dependents ?? []).toEqual([]);
  });
}
