import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import express, { type RequestHandler } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { alterHooks } from "@shared/alter";
import { electionStorage } from "./election-storage";

const state = vi.hoisted(() => ({
  rows: new Map<string, any>(), files: new Map<string, any>(),
  component: true, components: {} as Record<string, boolean>,
  medical: false, active: false, related: true, matched: true,
  relationData: undefined as undefined | { availableToWorkersInElectionWizards: boolean },
  policyChecks: {} as Record<string, (user: any, entityId?: string) => boolean>,
  optionLookup: undefined as undefined | ((type: string, id: string) => any),
  optionRows: [] as any[],
}));
vi.mock("../../../../../server/services/access-policy-evaluator", async original => {
  const allowed = (user: any, policy: string, entityId?: string) => {
    if (!user) return false;
    if (policy === "authenticated") return true;
    if (policy === "admin") return user.role === "admin";
    if (policy === "staff") return user.role === "staff" || user.role === "admin";
    const own = user.role === "staff" || user.role === "admin" ||
      (user.role === "worker" && entityId === "own-worker");
    if (policy === "worker.mine" || policy === "worker.view") return own;
    return state.policyChecks[policy]?.(user, entityId) ?? false;
  };
  return {
    ...await original<any>(),
    checkAccessInline: async (req: any, policy: string, entityId?: string) =>
      ({ granted: allowed(req.user?.dbUser, policy, entityId) }),
    checkAccess: async (policy: string, user: any, entityId?: string) =>
      ({ granted: allowed(user, policy, entityId) }),
    buildContext: async (req: any) => ({ user: req.user?.dbUser }),
  };
});
vi.mock("../../../../../server/modules/components", () => ({
  isComponentEnabled: async (id: string) => state.component && state.components[id] !== false,
  requireComponent: (id: string) => ((_req: any, res: any, next: any) =>
    state.component && state.components[id] !== false ? next() : res.sendStatus(403)),
}));
vi.mock("../../../../../server/services/component/cache", async original => ({
  ...await original<any>(),
  isComponentEnabledSync: (id: string) => state.component && state.components[id] !== false,
}));
vi.mock("../../../../../server/plugins/wizards", async () =>
  await import("../../../../../server/plugins/wizards/registry"));
vi.mock("../../../../../server/storage/transaction-context", async original => ({
  ...await original<any>(), runInTransaction: async (callback: any) => callback(),
}));
vi.mock("../../../../../server/plugins/wizards/attachments", () => ({
  createWizardAttachment: async (input: any) => {
    const file = { id: `file-${state.files.size}`, fileName: input.fileName, wizardId: input.wizardId };
    state.files.set(file.id, file);
    return file;
  },
  listWizardAttachments: async (wizardId: string) =>
    [...state.files.values()].filter(file => file.wizardId === wizardId),
  deleteWizardWithAttachments: async () => ({ deleted: true }),
}));
vi.mock("../../../../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} },
  createUnifiedOptionsStorage: () => ({
    get: async (type: string, id: string) => type === "worker-relation-type"
      ? { id, name: "Spouse", data: state.relationData }
      : state.optionLookup?.(type, id) ?? { id, name: "New", closed: false },
    list: async () => state.optionRows,
  }),
  createUnifiedOptionsStorageImpl: () => ({
    get: async (type: string, id: string) => type === "worker-relation-type"
      ? { id, name: "Spouse", data: state.relationData }
      : state.optionLookup?.(type, id) ?? { id, name: "New", closed: false },
    list: async () => state.optionRows,
  }),
}));
vi.mock("../../../server/plugins/trust/eligibility/executor", () => ({
  evaluateBenefitEligibility: async () => ({ eligible: true, results: [] }),
  pluginConfigToEligibilityRule: vi.fn(),
}));

import { storage } from "../../../../../server/storage";
import { checkAccessInline } from "../../../../../server/services/access-policy-evaluator";
import { registerWizardRoutes } from "../../../../../server/modules/wizards";
import { registerWizardDispatcherRoutes } from "../../../../../server/plugins/wizards/dispatcher";
const relationRouteModules = import.meta.glob<{
  registerWorkerRelationsRoutes: typeof registerWizardRoutes;
}>("../../../../worker.relations/server/modules/workers/relations.ts", { eager: true });
// This integration fixture exercises the real route only when its discovered
// producer is installed; absent source must not break the retained app check.
const electionRouteModules = import.meta.glob<{
  registerWorkerTrustElectionsRoutes: typeof registerWizardRoutes;
}>("../../../../trust.elections/server/modules/trust/elections.ts", { eager: true });

const activeView = () => ({
  id: "current-election", workerId: "own-worker", employerId: "employer",
  employerName: "Fictional employer", policyId: "policy", policyName: "Policy",
  benefitIds: ["medical"], benefits: [{ id: "medical", name: "Medical" }],
  relationshipIds: [], relationships: [],
});

/** Ordinary enrollment/relationship routes with isolated identities and storage doubles. */
export function createWorkerEnrollmentFixture() {
  let server: Server;
  let origin: string;
  let app: ReturnType<typeof express>;
  const requireAuth: RequestHandler = (req, res, next) => {
    const role = req.header("x-fixture-actor");
    if (!role) return void res.sendStatus(401);
    req.user = { claims: { sub: role }, dbUser: { id: role, role } } as any;
    next();
  };
  const requireAccess = (
    policy: string, entity?: (req: any) => string | Promise<string | undefined> | undefined,
  ): RequestHandler => async (req, res, next) => {
    if ((await checkAccessInline(req, policy, await entity?.(req))).granted) next();
    else res.sendStatus(403);
  };
  const request = async (path: string, method = "GET", body?: any, actor = "worker") =>
    fetch(`${origin}${path}`, {
      method, headers: { "Content-Type": "application/json", ...(actor ? { "x-fixture-actor": actor } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const create = async (type: string, overrides: any = {}, actor = "worker") =>
    request("/api/wizards", "POST", {
      type, entityId: "own-worker", data: { launchArguments: { workerId: "own-worker" } }, ...overrides,
    }, actor);
  const step = async (id: string, name: string, input: any, actor = "worker") =>
    request(`/api/wizards/${id}/dispatch/${name}/submit`, "POST", { input }, actor);
  const upload = async (id: string, stepId: string, actor = "worker") => {
    const data = new FormData();
    data.append("file", new Blob(["fictional evidence"], { type: "application/pdf" }), "evidence.pdf");
    return fetch(`${origin}/api/wizards/${id}/dispatch/${stepId}/upload`, {
      method: "POST", headers: { "x-fixture-actor": actor }, body: data,
    });
  };
  beforeAll(async () => {
    if (!alterHooks.isClosed()) {
      const enabled = (id: string) => state.component && state.components[id] !== false;
      alterHooks.close({ isKnown: () => true, isEnabled: enabled, isEnabledSync: enabled });
    }
    vi.spyOn(storage.wizards, "getById").mockImplementation(async id => structuredClone(state.rows.get(id)));
    vi.spyOn(storage.wizards, "create").mockImplementation(async input => {
      const row = { id: `wizard-${state.rows.size}`, ...structuredClone(input) };
      state.rows.set(row.id, row);
      return row as any;
    });
    vi.spyOn(storage.wizards, "update").mockImplementation(async (id, input) => {
      const row = { ...state.rows.get(id), ...structuredClone(input) };
      state.rows.set(id, row);
      return row;
    });
    vi.spyOn(storage.wizards, "list").mockImplementation(async filters => [...state.rows.values()]
      .filter(row => (!filters?.type || row.type === filters.type) && (!filters?.entityId || row.entityId === filters.entityId)));
    vi.spyOn(storage.workers, "getWorker").mockImplementation(async id => ({ id }) as any);
    vi.spyOn(storage.workers, "getWorkerDisplayName").mockResolvedValue("Fictional Worker");
    vi.spyOn(storage.workerHours, "getCurrentEmployment").mockResolvedValue([{ employerId: "employer", home: true }] as any);
    vi.spyOn(storage.employers, "getEmployer").mockResolvedValue({ id: "employer", name: "Employer", denormPolicyId: "policy" } as any);
    vi.spyOn(storage.employerPolicyHistory, "getEmployerPolicyHistory").mockResolvedValue([]);
    vi.spyOn(storage.policies, "getPolicyById").mockResolvedValue({ id: "policy", name: "Policy", data: { benefitIds: ["medical"] } } as any);
    vi.spyOn(electionStorage(), "hasActiveMedicalOrDentalElection").mockImplementation(async () => state.medical);
    vi.spyOn(electionStorage(), "getActiveByWorker").mockImplementation(async workerId => state.active ? { ...activeView(), workerId } as any : undefined);
    vi.spyOn(electionStorage(), "getActiveViewByWorker").mockImplementation(async workerId => state.active ? { ...activeView(), workerId } as any : undefined);
    vi.spyOn(electionStorage(), "getViewById").mockImplementation(async () => activeView() as any);
    vi.spyOn(electionStorage(), "searchViews").mockResolvedValue([]);
    vi.spyOn(electionStorage(), "checkDualCoverage").mockResolvedValue([]);
    vi.spyOn(electionStorage(), "create").mockResolvedValue({ id: "posted-election" } as any);
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValue([]);
    vi.spyOn(storage.trustBenefits, "getAllTrustBenefits").mockResolvedValue([{ id: "medical", name: "Medical" }] as any);
    vi.spyOn(storage.trustBenefits, "getTrustBenefit").mockResolvedValue({ id: "medical", name: "Medical" } as any);
    vi.spyOn(storage.workerRelations, "searchWorkerRelations").mockImplementation(async params =>
      state.related ? [{ id: "established-relation", worker1: params.workerId, worker2: "dependent", relationType: "spouse" }] as any : []);
    vi.spyOn(storage.workerRelations, "create").mockResolvedValue({ id: "dependent-relation" } as any);
    vi.spyOn(storage.workerRelations, "update").mockResolvedValue({ id: "dependent-relation" } as any);
    vi.spyOn(storage.workers, "getWorkerBySSN").mockImplementation(async () =>
      state.matched ? { id: "dependent", contactId: "contact" } as any : undefined);
    vi.spyOn(storage.workers, "createWorker").mockResolvedValue({ id: "dependent-new" } as any);
    vi.spyOn(storage.workers, "updateWorkerSSN").mockResolvedValue(undefined as any);
    vi.spyOn(storage.workers, "updateWorkerContactBirthDate").mockResolvedValue(undefined as any);
    vi.spyOn(storage.workers, "updateWorkerContactGender").mockResolvedValue(undefined as any);
    vi.spyOn(storage.contacts, "getContact").mockResolvedValue({ birthDate: "1990-01-01", displayName: "Private Name" } as any);
    app = express();
    app.use(express.json());
    registerWizardRoutes(app, requireAuth, key => requireAccess(key));
    registerWizardDispatcherRoutes(app, requireAuth);
    const electionRoutes = Object.values(electionRouteModules)[0];
    if (!electionRoutes) throw new Error("Enrollment integration fixtures require installed Elections routes");
    electionRoutes.registerWorkerTrustElectionsRoutes(app, requireAuth, requireAccess);
    const relationRoutes = Object.values(relationRouteModules)[0];
    if (!relationRoutes) throw new Error("Enrollment integration fixtures require installed Relationships routes");
    relationRoutes.registerWorkerRelationsRoutes(app, requireAuth, requireAccess);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(() => {
    state.rows.clear(); state.files.clear(); vi.clearAllMocks();
    Object.assign(state, { component: true, components: {}, medical: false, active: false,
      related: true, matched: true, relationData: undefined,
      policyChecks: {}, optionLookup: undefined, optionRows: [] });
  });
  afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    vi.restoreAllMocks();
  });
  return { state, request, create, step, upload, getHttpRegistration: () => ({ app, requireAuth, requireAccess }) };
}
