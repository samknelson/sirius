import { createWorkerEnrollmentFixture } from "./fixtures/enrollment-self-service";
import { defineEnrollmentScopeContracts } from "./fixtures/enrollment-scope-contracts";
import { defineEnrollmentDependentContracts } from "./fixtures/enrollment-dependent-contracts";
import { describe, expect, it } from "vitest";
import { storage } from "../../../../server/storage";
import { benefitElectionEnrollmentPlugin } from "../../../../server/plugins/wizards/plugins/benefit-election-enrollment";
import { lifeEventEnrollmentPlugin } from "../../../../server/plugins/wizards/plugins/life-event-enrollment";
import { computeDefaultEffectiveDate } from "../../../../server/plugins/wizards/enrollment/foundation";
import workerMine from "../../../../shared/access-policies/worker/mine";
import { findSystemHelpsForPath } from "../../../../server/help/system";

const plugins = [benefitElectionEnrollmentPlugin, lifeEventEnrollmentPlugin];
const fixture = createWorkerEnrollmentFixture();
const { state, request, create, step, upload } = fixture;
const prepare = (plugin: { id: string }) => { state.active = plugin.id === "life_event_enrollment"; };

describe("worker-only enrollment authorization through real HTTP routes", () => {
  defineEnrollmentScopeContracts(plugins, fixture, prepare);
  defineEnrollmentDependentContracts(plugins, fixture, prepare);

  it("keeps disabled types available for staff manual relationship creation and editing", async () => {
    state.relationData = { availableToWorkersInElectionWizards: false };
    const body = { worker2: "dependent", relationType: "spouse", startYmd: "2026-01-01" };
    expect((await request("/api/workers/own-worker/relations", "POST", body, "staff")).status).toBe(201);
    expect(storage.workerRelations.create).toHaveBeenCalledWith(expect.objectContaining(body));
    expect((await request("/api/worker-relations/dependent-relation", "PATCH",
      { relationType: "spouse" }, "staff")).status).toBe(200);
    expect(storage.workerRelations.update).toHaveBeenCalledWith("dependent-relation", { relationType: "spouse" });
    expect((await request("/api/workers/own-worker/relations", "POST", body)).status).toBe(403);
  });
  it("retains staff launch compatibility and denies direct manual create to workers", async () => {
    expect((await create(plugins[0].id, { entityId: null }, "staff")).status).toBe(201);
    expect((await request("/api/workers/own-worker/trust-elections", "POST", {
      employerId: "employer", startYmd: "2026-01-01", benefitIds: ["medical"],
    })).status).toBe(403);
    expect(storage.workerTrustElections.create).not.toHaveBeenCalled();
    expect((await request("/api/workers/own-worker/trust-elections")).status).toBe(200);
    expect((await request("/api/workers/other-worker/trust-elections")).status).toBe(403);
  });
  it("permits new dependents and reuses established matches without deleting their relationship", async () => {
    const row = await (await create(plugins[0].id)).json();
    const documentFileId = (await (await upload(row.id, "dependents")).json()).data.pendingDocument.fileId;
    const input = { action: "add", ssn: "123-45-6789", birthDate: "1990-01-01",
      given: "Fictional", family: "Dependent", relationTypeId: "spouse", documentFileId };
    const matched = await step(row.id, "dependents", input);
    expect(matched.status).toBe(200);
    expect((await matched.json()).data.dependents[0]).toMatchObject({
      relationId: "established-relation", createdByWizard: false, matchedExisting: true,
    });
    expect(storage.workerRelations.create).not.toHaveBeenCalled();
    expect((await step(row.id, "dependents", { action: "remove", relationId: "established-relation" })).status).toBe(200);
    state.matched = false;
    expect((await step(row.id, "dependents", input)).status).toBe(200);
    expect(storage.workers.createWorker).toHaveBeenCalledWith("Fictional Dependent");
    expect(storage.workerRelations.create).toHaveBeenCalledWith(expect.objectContaining({
      worker1: "own-worker", worker2: "dependent-new",
    }));
  });
  it("does not let workers change an established relationship type to authorize a contact change", async () => {
    const row = await (await create(plugins[0].id)).json();
    const documentFileId = (await (await upload(row.id, "dependents")).json()).data.pendingDocument.fileId;
    expect((await step(row.id, "dependents", { action: "add", ssn: "123-45-6789",
      birthDate: "1990-01-01", relationTypeId: "different-type", gender: "forged-gender", documentFileId })).status)
      .toBeGreaterThanOrEqual(400);
    expect(storage.workers.updateWorkerContactGender).not.toHaveBeenCalled();
    expect(storage.workerRelations.create).not.toHaveBeenCalled();
  });
  it("gates own-worker eligibility and creation on current elections and components", async () => {
    for (const endpoint of ["first-time", "life-event"]) {
      expect((await request(`/api/workers/other-worker/trust-elections/${endpoint}-eligibility`)).status).toBe(403);
      expect((await request(`/api/workers/own-worker/trust-elections/${endpoint}-eligibility`,
        "GET", undefined, "unlinked")).status).toBe(403);
    }
    state.medical = true;
    expect((await (await request("/api/workers/own-worker/trust-elections/first-time-eligibility")).json()).eligible).toBe(false);
    for (const plugin of plugins) expect((await create(plugin.id)).status).toBe(400);
    state.component = false;
    expect((await create(plugins[0].id)).status).toBe(403);
  });
  it.each(plugins)("completes worker evidence, signature, review and post for $id", async plugin => {
    const life = plugin.id === "life_event_enrollment";
    prepare(plugin);
    const row = await (await create(plugin.id)).json();
    const post = () => step(row.id, "review", { action: "post" });
    expect((await post()).status).toBeGreaterThanOrEqual(400);
    if (life) expect((await step(row.id, "event_type", { eventType: "marriage" })).status).toBe(200);
    else {
      expect((await step(row.id, "employer_policy", { employerId: "employer" })).status).toBe(200);
      expect((await step(row.id, "benefits", { benefitIds: ["medical"] })).status).toBe(200);
    }
    const lookup = await step(row.id, "dependents", { action: "lookup", ssn: "123-45-6789", birthDate: "1990-01-01" });
    expect(lookup.status).toBe(200);
    expect((await lookup.json()).data.dependentLookup).not.toHaveProperty("workerId");
    const add = { action: "add", ssn: "123-45-6789", birthDate: "1990-01-01",
      relationTypeId: "spouse", documentFileId: "foreign-file" };
    state.files.set("foreign-file", { id: "foreign-file", wizardId: "other-enrollment" });
    expect((await step(row.id, "dependents", add)).status).toBeGreaterThanOrEqual(400);
    expect(storage.workerRelations.create).not.toHaveBeenCalled();
    const evidence = await upload(row.id, "dependents");
    expect(evidence.status).toBe(200);
    const documentId = (await evidence.json()).data.pendingDocument.fileId;
    expect((await step(row.id, "dependents", { ...add, documentFileId: documentId })).status).toBe(200);
    expect((await step(row.id, "effective_date", { startYmd: computeDefaultEffectiveDate() })).status).toBe(200);
    expect((await upload(row.id, "signature")).status).toBe(200);
    const signature = state.rows.get(row.id).data.signature;
    const storedSignature = state.files.get(signature.fileId);
    state.files.delete(signature.fileId);
    expect((await post()).status).toBeGreaterThanOrEqual(400);
    expect(storage.workerTrustElections.create).not.toHaveBeenCalled();
    state.files.set(signature.fileId, storedSignature);
    if (life) state.active = false;
    else state.medical = true;
    expect((await post()).status).toBeGreaterThanOrEqual(400);
    expect(storage.workerTrustElections.create).not.toHaveBeenCalled();
    Object.assign(state, { active: life, medical: false });
    const posted = await post();
    expect(posted.status, await posted.clone().text()).toBe(200);
    expect((await posted.json()).status).toBe("posted");
    expect(storage.workerTrustElections.create).toHaveBeenCalledWith("own-worker", expect.objectContaining({
      enrollmentType: life ? "life_event" : "first_time",
    }));
    expect((await step(row.id, "signature", { signature: { type: "typed", value: "Again" } })).status).toBeGreaterThanOrEqual(400);
  });
});

describe("actual ownership policy and built-in help", () => {
  it("requires worker permission and exact linked identity, while retaining staff", async () => {
    for (const [permissions, linked, entityId, granted] of [
      [["worker"], "own", "own", true], [["worker"], "own", "other", false],
      [["worker"], null, "own", false], [[], "own", "own", false], [["staff"], null, "other", true],
    ] as const) {
      expect((await workerMine.evaluate!({
        hasPermission: async (permission: string) => (permissions as readonly string[]).includes(permission),
        getUserWorker: async () => linked ? { id: linked } : null, entityId,
      } as any)).granted).toBe(granted);
    }
  });
  it("separates worker and staff help and keeps matching narrow", () => {
    for (const tab of ["current", "list"]) {
      const helps = findSystemHelpsForPath(`/workers/fictional/elections/${tab}`);
      const entry = helps.find(help => help.id === "system:elections-current")!;
      expect(entry.details).toContain("own linked worker");
      expect(entry.details).toContain("<strong>New Election");
      expect(helps.some(help => help.id === "system:enrollment-review")).toBe(false);
    }
    for (const path of ["/workers/fictional/elections/current/edit", "/workers/fictional/benefits/current",
      "/workers/fictional/elections/listing", "/config/helps"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === "system:elections-current")).toBe(false);
    }
    expect(findSystemHelpsForPath("/trust/enrollment-queue").some(help => help.id === "system:enrollment-review")).toBe(true);
  });
});
