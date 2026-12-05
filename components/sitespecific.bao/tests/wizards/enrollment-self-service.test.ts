import { createWorkerEnrollmentFixture } from "../../../trust.benefits/tests/wizards/fixtures/enrollment-self-service";
import { defineEnrollmentScopeContracts } from "../../../trust.benefits/tests/wizards/fixtures/enrollment-scope-contracts";
import { defineEnrollmentDependentContracts } from "../../../trust.benefits/tests/wizards/fixtures/enrollment-dependent-contracts";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { alterHooks } from "@shared/alter";
import { storage } from "../../../../server/storage";
import { benefitElectionEnrollmentPlugin } from "../../../trust.benefits/server/plugins/wizards/plugins/benefit-election-enrollment";
import { lifeEventEnrollmentPlugin } from "../../../trust.benefits/server/plugins/wizards/plugins/life-event-enrollment";
import { openEnrollmentEnrollmentPlugin } from "../../server/plugins/wizards/plugins/open-enrollment-enrollment";
import { baoCobraEnrollmentPlugin } from "../../server/plugins/wizards/plugins/bao-cobra-enrollment";
import { registerOpenEnrollmentWindowsRoutes } from "../../server/modules/trust/open-enrollment-windows";
import { registerOpenEnrollmentEligibilityRoute } from "../../server/modules/trust/open-enrollment-eligibility";
import { registerEnrollment } from "../../server/enrollment";
import { systemHelpEntriesHook, findSystemHelpsForPath } from "../../../../server/help/system";
import { baoCobraHelp } from "../../server/help/system/bao-cobra";

const owned = { cobra: false, window: true, deadline: "2099-12-31", elected: false, caseClosed: false };
registerEnrollment();
alterHooks.registerSync(systemHelpEntriesHook, {
  id: "fixture.bao.cobra-help", component: "sitespecific.bao", priority: 10, metadata: {},
  description: "Supply owned enrollment guidance", alter: entries => [...entries, baoCobraHelp],
});
const fixture = createWorkerEnrollmentFixture();
const { state, request, create, step, upload } = fixture;
const plugins = [openEnrollmentEnrollmentPlugin, baoCobraEnrollmentPlugin];
const caseRow = () => ({
  id: "case", coveredPersonWorkerId: "own-worker", subscriberWorkerId: "own-worker",
  statusId: "new", electionMadeYmd: owned.elected ? "2026-01-01" : null,
  lastDayToElectYmd: owned.deadline, cobraEffectiveYmd: "2026-01-01",
  source: "manual", medicalBenefitLostId: "medical", dentalBenefitLostId: null,
});
const windowRow = { id: "window", planYear: 2027, startYmd: "2026-01-01", endYmd: "2026-12-31", notes: null, data: null };
beforeAll(() => {
  vi.spyOn(storage.policies, "getPolicyBySiriusId").mockResolvedValue({ id: "cobra-policy" } as any);
  vi.spyOn(storage.employers, "getBySiriusId").mockResolvedValue({ id: "cobra-employer" } as any);
  vi.spyOn(storage.baoCobraCases, "hasActiveCaseForCoveredPerson").mockImplementation(async () => owned.cobra);
  vi.spyOn(storage.baoCobraCases, "listActiveUnelectedCasesForCoveredPerson").mockImplementation(async () =>
    owned.cobra && !owned.elected && !owned.caseClosed ? [caseRow()] as any : []);
  vi.spyOn(storage.baoCobraCases, "getRaw").mockImplementation(async () => caseRow() as any);
  vi.spyOn(storage.baoCobraCases, "getForUpdate").mockImplementation(async () => caseRow() as any);
  vi.spyOn(storage.baoCobraCases, "updateEnforcingInvariants").mockResolvedValue(caseRow() as any);
  vi.spyOn(storage.baoCobraRates, "tableExists").mockResolvedValue(true);
  vi.spyOn(storage.baoCobraRates, "getEffectiveRate").mockResolvedValue({ rate: "100.00" } as any);
  vi.spyOn(storage.openEnrollmentWindows, "tableExists").mockResolvedValue(true);
  vi.spyOn(storage.openEnrollmentWindows, "getAll").mockResolvedValue([windowRow] as any);
  vi.spyOn(storage.openEnrollmentWindows, "get").mockResolvedValue(windowRow as any);
  vi.spyOn(storage.openEnrollmentWindows, "getByPlanYear").mockResolvedValue(undefined);
  vi.spyOn(storage.openEnrollmentWindows, "create").mockResolvedValue(windowRow as any);
  vi.spyOn(storage.openEnrollmentWindows, "update").mockResolvedValue(windowRow as any);
  vi.spyOn(storage.openEnrollmentWindows, "delete").mockResolvedValue(true);
  vi.spyOn(storage.openEnrollmentWindows, "getActiveWindow").mockImplementation(async () =>
    owned.window ? { ...windowRow, endYmd: "2099-12-31" } as any : undefined);
  const { app, requireAuth, requireAccess } = fixture.getHttpRegistration();
  registerOpenEnrollmentWindowsRoutes(app, requireAuth, key => requireAccess(key));
  registerOpenEnrollmentEligibilityRoute(app, requireAuth, key => requireAccess(key),
    (key, entity) => async (req, res, next) => {
      if (entity && typeof entity !== "function") throw new Error("This fixture expects an entity resolver");
      await requireAccess(key, entity)(req, res, next);
      return undefined;
    });
});
beforeEach(() => {
  Object.assign(owned, { cobra: false, window: true, deadline: "2099-12-31", elected: false, caseClosed: false });
  state.policyChecks["worker.cobra"] = (user, entityId) => owned.cobra && !owned.caseClosed &&
    (user.role === "staff" || user.role === "admin" || (user.role === "worker" && entityId === "own-worker"));
  state.optionLookup = (_type, id) => ({ id, name: "New", closed: owned.caseClosed });
  state.optionRows = [{ id: "pending", name: "Pending First Payment", closed: false }];
});

describe("owned worker enrollment authorization", () => {
  defineEnrollmentScopeContracts(plugins, fixture,
    plugin => { owned.cobra = plugin.id === baoCobraEnrollmentPlugin.id; },
    plugin => plugin.id === baoCobraEnrollmentPlugin.id ? [{ coveredPersonWorkerId: "other-worker" }] : []);
  defineEnrollmentDependentContracts([openEnrollmentEnrollmentPlugin], fixture, () => {}, () => "2027-01-01");

  it("refuses regular enrollment for active COBRA cases and enforces COBRA election deadlines", async () => {
    state.active = true;
    owned.cobra = true;
    for (const endpoint of ["first-time", "life-event", "open-enrollment"]) {
      expect((await request(`/api/workers/other-worker/trust-elections/${endpoint}-eligibility`)).status).toBe(403);
      expect((await request(`/api/workers/own-worker/trust-elections/${endpoint}-eligibility`,
        "GET", undefined, "unlinked")).status).toBe(403);
      expect(await (await request(`/api/workers/own-worker/trust-elections/${endpoint}-eligibility`)).json())
        .toMatchObject({ eligible: false, reason: expect.stringContaining("COBRA") });
    }
    for (const plugin of [benefitElectionEnrollmentPlugin, lifeEventEnrollmentPlugin, openEnrollmentEnrollmentPlugin]) {
      expect((await create(plugin.id)).status).toBe(400);
    }
    owned.deadline = "2000-01-01";
    expect((await create(baoCobraEnrollmentPlugin.id)).status).toBe(400);
  });
  it("does not retain BAO-only enrollment protections when BAO is disabled", async () => {
    owned.cobra = true;
    state.active = true;
    state.components["sitespecific.bao"] = false;
    for (const endpoint of ["first-time", "life-event"]) {
      expect((await (await request(`/api/workers/own-worker/trust-elections/${endpoint}-eligibility`)).json()).eligible).toBe(true);
    }
    for (const plugin of [benefitElectionEnrollmentPlugin, lifeEventEnrollmentPlugin]) {
      expect((await create(plugin.id)).status).toBe(201);
    }
    expect(storage.baoCobraCases.hasActiveCaseForCoveredPerson).not.toHaveBeenCalled();
    expect((await request("/api/workers/own-worker/trust-elections")).status).toBe(200);
  });
  it.each(["sitespecific.bao", "trust.elections", "trust.benefits"])(
    "requires %s for Open Enrollment discovery, eligibility, launch and continuation", async componentId => {
      state.components[componentId] = false;
      const types = await (await request("/api/wizard-types", "GET", undefined, "admin")).json();
      expect(types.some((type: any) => type.name === openEnrollmentEnrollmentPlugin.id)).toBe(false);
      expect((await request(`/api/wizard-types/${openEnrollmentEnrollmentPlugin.id}/launch-schema`,
        "GET", undefined, "admin")).status).toBe(403);
      expect((await request("/api/workers/own-worker/trust-elections/open-enrollment-eligibility")).status).toBe(403);
      expect((await create(openEnrollmentEnrollmentPlugin.id, {}, "admin")).status).toBe(403);
      expect(storage.wizards.create).not.toHaveBeenCalled();
      state.rows.set("existing-open-enrollment", {
        id: "existing-open-enrollment", type: openEnrollmentEnrollmentPlugin.id,
        status: "draft", currentStep: "employer_policy", entityId: "own-worker",
        data: { workerId: "own-worker", launchArguments: { workerId: "own-worker" }, progress: {} },
      });
      expect((await request("/api/wizards/existing-open-enrollment", "GET", undefined, "admin")).status).toBe(403);
      expect((await step("existing-open-enrollment", "employer_policy", { employerId: "employer" }, "admin")).status).toBe(403);
    },
  );
  it.each(["sitespecific.bao", "trust.elections"])(
    "blocks every Open Enrollment window API operation when %s is disabled", async componentId => {
      state.components[componentId] = false;
      const calls: Array<[string, string, any?, string?]> = [
        ["GET", "/api/trust/open-enrollment-windows/active", undefined, "staff"],
        ["GET", "/api/trust/open-enrollment-windows", undefined, "staff"],
        ["GET", "/api/trust/open-enrollment-windows/window", undefined, "staff"],
        ["POST", "/api/trust/open-enrollment-windows", { planYear: 2028, startYmd: "2027-10-01", endYmd: "2027-10-31" }, "admin"],
        ["PATCH", "/api/trust/open-enrollment-windows/window", { notes: "Changed" }, "admin"],
        ["DELETE", "/api/trust/open-enrollment-windows/window", undefined, "admin"],
      ];
      for (const [method, path, body, actor] of calls) expect((await request(path, method, body, actor)).status, `${method} ${path}`).toBe(403);
      for (const method of ["getAll", "get", "getByPlanYear", "create", "update", "delete"] as const) {
        expect(storage.openEnrollmentWindows[method]).not.toHaveBeenCalled();
      }
    },
  );
  it("serves and mutates Open Enrollment windows when its components are enabled", async () => {
    for (const path of ["active", "", "window"]) {
      expect((await request(`/api/trust/open-enrollment-windows${path ? `/${path}` : ""}`,
        "GET", undefined, "staff")).status).toBe(200);
    }
    expect((await request("/api/trust/open-enrollment-windows", "POST", {
      planYear: 2027, startYmd: "2026-01-01", endYmd: "2026-12-31",
    }, "admin")).status).toBe(201);
    expect((await request("/api/trust/open-enrollment-windows/window", "PATCH", { notes: "Updated" }, "admin")).status).toBe(200);
    expect((await request("/api/trust/open-enrollment-windows/window", "DELETE", undefined, "admin")).status).toBe(204);
    for (const method of ["getActiveWindow", "create", "update", "delete"] as const) expect(storage.openEnrollmentWindows[method]).toHaveBeenCalled();
  });
  it.each(plugins)("completes worker evidence, signature, review and post for $id", async plugin => {
    const cobra = plugin.id === baoCobraEnrollmentPlugin.id;
    owned.cobra = cobra;
    const row = await (await create(plugin.id)).json();
    const post = () => step(row.id, "review", { action: "post" });
    expect((await post()).status).toBeGreaterThanOrEqual(400);
    if (cobra) {
      expect((await step(row.id, "coverage", { coverageChoice: "medical" })).status).toBe(200);
      expect((await step(row.id, "covered_people", { relationIds: [] })).status).toBe(200);
    } else {
      expect((await step(row.id, "employer_policy", { employerId: "employer" })).status).toBe(200);
      expect((await step(row.id, "benefits", { benefitIds: ["medical"] })).status).toBe(200);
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
      expect((await step(row.id, "effective_date", { startYmd: "2027-01-01" })).status).toBe(200);
    }
    expect((await upload(row.id, "signature")).status).toBe(200);
    const signature = state.rows.get(row.id).data.signature;
    const storedSignature = state.files.get(signature.fileId);
    state.files.delete(signature.fileId);
    expect((await post()).status).toBeGreaterThanOrEqual(400);
    expect(storage.workerTrustElections.create).not.toHaveBeenCalled();
    state.files.set(signature.fileId, storedSignature);
    if (cobra) owned.deadline = "2000-01-01";
    else owned.window = false;
    expect((await post()).status).toBeGreaterThanOrEqual(400);
    expect(storage.workerTrustElections.create).not.toHaveBeenCalled();
    Object.assign(owned, { deadline: "2099-12-31", window: true });
    const posted = await post();
    expect(posted.status, await posted.clone().text()).toBe(200);
    expect((await posted.json()).status).toBe("posted");
    expect(storage.workerTrustElections.create).toHaveBeenCalledWith("own-worker",
      expect.objectContaining({ enrollmentType: cobra ? "cobra" : "open_enrollment" }));
    expect((await step(row.id, "signature", { signature: { type: "typed", value: "Again" } })).status).toBeGreaterThanOrEqual(400);
  });
  it("offers worker COBRA guidance only while BAO is enabled", () => {
    const path = "/workers/fictional/sitespecific/bao/cobra";
    expect(findSystemHelpsForPath(path).find(help => help.id === "system:bao-cobra-lifecycle")?.details).toContain("Worker self-service");
    state.components["sitespecific.bao"] = false;
    expect(findSystemHelpsForPath(path).some(help => help.id === "system:bao-cobra-lifecycle")).toBe(false);
  });
});
