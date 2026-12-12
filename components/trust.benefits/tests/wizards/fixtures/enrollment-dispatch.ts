import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import express from "express";
import session from "express-session";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { alterHooks } from "@shared/alter";
import { electionStorage } from "./election-storage";

const state = vi.hoisted(() => ({
  rows: new Map<string, any>(), events: [] as string[], admin: false,
  failSave: false, failNavigation: false, release: undefined as (() => void) | undefined,
  holdSave: undefined as Promise<void> | undefined,
  matched: false, dependentDob: "", relationOptions: [] as Array<{ id: string; name: string }>,
}));
vi.mock("../../../../../server/storage/unified-options", () => ({
  createUnifiedOptionsStorage: () => ({
    get: async (_type: string, id: string) => state.relationOptions.find(option => option.id === id),
  }),
}));
vi.mock("../../../../../server/plugins/_core", async original => ({
  ...await original<any>(), enforcePluginGating: async () => ({ ok: true }),
}));
vi.mock("../../../../../server/plugins/wizards/entity-access", () => ({
  enforceWizardEntityAccess: async () => ({ ok: true }),
  enforceWizardRecordAccess: async () => ({ ok: true }),
}));
vi.mock("../../../../../server/services/access-policy-evaluator", async original => ({
  ...await original<any>(), checkAccessInline: async () => ({ granted: state.admin }),
}));
vi.mock("../../../server/plugins/trust/eligibility/executor", () => ({
  evaluateBenefitEligibility: async () => ({ eligible: true, results: [] }),
  pluginConfigToEligibilityRule: vi.fn(),
}));
vi.mock("../../../../../server/plugins/wizards/attachments", () => ({
  createWizardAttachment: async (input: any) => ({ id: "signature-file", fileName: input.fileName }),
  listWizardAttachments: async () => [{ id: "signature-file" }, { id: "document-file" }],
}));

import { storage } from "../../../../../server/storage";
import { registerWizardDispatcherRoutes } from "../../../../../server/plugins/wizards/dispatcher";
import { wizardPluginRegistry } from "../../../../../server/plugins/wizards/registry";
import { CHILD_ENROLLMENT_RELATIONSHIPS, ADULT_ENROLLMENT_RELATIONSHIPS } from "@shared/utils/enrollment-dependent-age";
import { getAllSystemHelps, systemHelpEntriesHook, type SystemHelpEntry } from "../../../../../server/help/system";
import { resolvePageHelp } from "../../../../../server/help/resolver";
import { extractWizardIdFromPath } from "../../../../../server/help/path-match";

/** Shared test-only dispatcher, cookie-backed authentication, and ordinary storage doubles. */
export function createEnrollmentDispatchFixture(
  defaultPlugin: { id: string },
  options: { systemHelpEntries?: SystemHelpEntry[] } = {},
) {
  let server: Server;
  let origin: string;
  let cookie: string;
  function seed(plugin = defaultPlugin, currentStep = "benefits", extra: any = {}) {
    const row = { id: "enrollment-fixture", type: plugin.id, status: "draft", currentStep,
      data: { workerId: "worker-fixture", policyId: "policy-fixture", benefitIds: ["medical"],
        progress: {}, ...extra } };
    state.rows.set(row.id, row);
    return row;
  }
  const send = async (suffix: string, input: any, signedIn = true) => fetch(
    `${origin}/api/wizards/enrollment-fixture/dispatch/${suffix}`, {
      method: "POST", headers: { "Content-Type": "application/json", ...(signedIn ? { cookie } : {}) },
      body: JSON.stringify(input),
    },
  );
  const post = async (suffix: string, input: any) => {
    const response = await send(suffix, { input });
    return { status: response.status, body: await response.json() };
  };
  beforeAll(async () => {
    if (!alterHooks.isClosed()) {
      if (options.systemHelpEntries?.length) {
        alterHooks.registerSync(systemHelpEntriesHook, {
          id: "fixture.enrollment.help", component: "fixture.enrollment", priority: 10,
          metadata: {}, description: "Supply isolated fixture guidance",
          alter: entries => [...entries, ...options.systemHelpEntries!],
        });
      }
      const enabled = (id: string) => id === "fixture.enrollment";
      alterHooks.close({ isKnown: () => true, isEnabled: enabled, isEnabledSync: enabled });
    }
    state.relationOptions = [...CHILD_ENROLLMENT_RELATIONSHIPS, ...ADULT_ENROLLMENT_RELATIONSHIPS]
      .map((name, i) => ({ id: `configured-${i}`, name }));
    vi.spyOn(storage.wizards, "getById").mockImplementation(async id => structuredClone(state.rows.get(id)));
    vi.spyOn(storage.wizards, "update").mockImplementation(async (id, updates) => {
      const saving = !(updates as any).currentStep;
      state.events.push(saving ? "save" : "navigate");
      if (saving && state.holdSave) await state.holdSave;
      if ((saving && state.failSave) || (!saving && state.failNavigation)) {
        throw new Error(saving ? "Fixture persistence unavailable" : "Fixture navigation unavailable");
      }
      const row = { ...state.rows.get(id), ...structuredClone(updates) };
      state.rows.set(id, row);
      return structuredClone(row);
    });
    vi.spyOn(storage.workers, "getWorker").mockResolvedValue({ id: "worker-fixture" } as any);
    vi.spyOn(storage.workers, "getWorkerBySSN").mockImplementation(async () =>
      state.matched ? { id: "dependent-fixture", contactId: "dependent-contact" } as any : undefined);
    vi.spyOn(storage.contacts, "getContact").mockImplementation(async () =>
      ({ id: "dependent-contact", birthDate: state.dependentDob, displayName: "Fictional Dependent" }) as any);
    vi.spyOn(storage.workers, "createWorker").mockResolvedValue({ id: "dependent-fixture" } as any);
    vi.spyOn(storage.workers, "updateWorkerSSN").mockResolvedValue(undefined as any);
    vi.spyOn(storage.workers, "updateWorkerContactBirthDate").mockResolvedValue(undefined as any);
    vi.spyOn(storage.workers, "updateWorkerContactGender").mockResolvedValue(undefined as any);
    vi.spyOn(storage.workerRelations, "searchWorkerRelations").mockImplementation(async params =>
      state.matched ? [{ id: "dependent-relation", worker1: params.workerId,
        worker2: "dependent-fixture", relationType: params.relationTypeId ?? state.relationOptions[0].id }] as any : []);
    vi.spyOn(storage.workerRelations, "create").mockResolvedValue({ id: "dependent-relation" } as any);
    vi.spyOn(storage.workerRelations, "delete").mockResolvedValue(true);
    vi.spyOn(electionStorage(), "checkDualCoverage").mockResolvedValue([]);
    vi.spyOn(storage.policies, "getPolicyById").mockResolvedValue({ id: "policy-fixture",
      data: { benefitIds: ["medical", "medical-alt"] } } as any);
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValue([]);
    vi.spyOn(storage.trustBenefits, "getAllTrustBenefits").mockResolvedValue(
      ["medical", "medical-alt"].map(id => ({ id, name: id, benefitType: "medical-type",
        benefitTypeName: "Medical", benefitTypeOnlyOne: true })) as any,
    );
    vi.spyOn(electionStorage(), "getActiveByWorker").mockResolvedValue({ benefitIds: ["medical"] } as any);
    const app = express();
    app.use(express.json());
    // No production sessions, users, configuration, or database writes.
    app.use(session({ secret: randomUUID(), resave: false, saveUninitialized: false }));
    app.post("/api/fixture/login", (req, res) => {
      (req.session as any).fixtureUser = true;
      res.json({ signedIn: true });
    });
    const requireAuth: express.RequestHandler = (req, res, next) => {
      if (!(req.session as any).fixtureUser) return void res.sendStatus(401);
      req.user = { claims: { sub: "fixture-staff" }, dbUser: { id: "fixture-staff" } } as any;
      next();
    };
    app.get("/api/wizards/:id", requireAuth, async (req, res) => {
      const row = state.rows.get(req.params.id);
      const plugin = wizardPluginRegistry.get(row.type)!;
      res.json({ ...row, manifest: await wizardPluginRegistry.computeManifest(plugin, row) });
    });
    app.get("/api/helps/lookup", requireAuth, (req, res) => {
      const path = String(req.query.path);
      const wizardId = extractWizardIdFromPath(path);
      const row = wizardId ? state.rows.get(wizardId) : undefined;
      const { resolved } = resolvePageHelp({
        path,
        audience: state.admin ? "admin" : "worker",
        context: { wizardType: row?.type ?? null, wizardAccessDenied: Boolean(wizardId && !row) },
        systemEntries: getAllSystemHelps() as any,
      });
      res.json(resolved);
    });
    app.get("/api/auth/user", requireAuth, (_req, res) => res.json({
      user: { id: "fixture-staff", email: null, firstName: "Fixture", lastName: "User", isActive: true },
      permissions: state.admin ? ["staff", "admin"] : ["worker"],
      components: [], masquerade: { isMasquerading: false },
      timezone: { systemTimeZone: "UTC", userTimeZone: null, allowUserTimezones: false },
    }));
    app.get("/api/options/worker-relation-type", requireAuth, (_req, res) => res.json(state.relationOptions));
    app.get("/api/options/gender", requireAuth, (_req, res) => res.json([
      { id: "gender-nota", name: "Specify Gender", nota: true },
    ]));
    registerWizardDispatcherRoutes(app, requireAuth);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const login = await fetch(`${origin}/api/fixture/login`, { method: "POST" });
    cookie = login.headers.get("set-cookie")!.split(";")[0];
  });
  beforeEach(() => {
    state.rows.clear(); state.events = []; state.admin = false; state.failSave = false;
    state.failNavigation = false; state.release = undefined; state.holdSave = undefined;
    state.matched = false;
  });
  afterEach(() => state.release?.());
  afterAll(async () => {
    vi.restoreAllMocks();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  return { state, seed, send, post, getOrigin: () => origin };
}
