import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { registerHelpRoutes } from "../../server/modules/helps";
import { getAllSystemHelps, systemHelpEntriesHook, type SystemHelpEntry } from "../../server/help/system";
import { likePatternMatches } from "../../server/help/path-match";
import { alterHooks } from "../../shared/alter";
import {
  deriveHelpAudienceFromPermissions,
  isAudienceEligible,
  type HelpAudience,
} from "../../shared/help";

// Register synthetic component-contributed wizard guides so the route tests
// verify cross-wizard isolation without hardcoding optional component imports.
if (!alterHooks.isClosed()) {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.workflow-help-routes.wizard-fixtures",
    component: "test.workflow-help-routes",
    priority: 10,
    metadata: {},
    description: "Register fixture wizard guides for route contract tests",
    alter: (entries): SystemHelpEntry[] => [
      ...entries,
      {
        id: "system:fixture-edi-wizard" as const,
        paths: ["/wizards/%"],
        audiences: ["admin"],
        wizardTypes: ["trust_provider_edi"],
        summary: "EDI wizard guide",
        details: "<p>EDI-only instructions.</p>",
      },
      {
        id: "system:fixture-enrollment-wizard" as const,
        paths: ["/wizards/%"],
        audiences: ["admin", "staff", "worker"],
        wizardTypes: ["benefit_election_enrollment"],
        summary: "Enrollment wizard guide",
        details: "<p>Enrollment-only instructions.</p>",
      },
    ],
  });
  const enabled = (id: string) => id === "test.workflow-help-routes";
  alterHooks.close({ isKnown: () => true, isEnabled: enabled, isEnabledSync: enabled });
}

const localHelp = Object.freeze({
  id: "fictional-local-help",
  paths: ["/employers/%/wizards"],
  summary: "Organization-specific review",
  details: "<p>Retained local procedure.</p>",
  data: null,
});
const localOnlyHelp = Object.freeze({
  id: "fictional-local-only",
  paths: ["/custom-org-page/%"],
  summary: "Local-only workflow guide",
  details: "<p>Follow internal intake checklist.</p>",
  data: null,
});
const allLocals = [localHelp, localOnlyHelp];
const before = JSON.stringify(allLocals);

const local = {
  getAll: vi.fn(async () => allLocals),
  findMatchingForPath: vi.fn(async (path: string) =>
    allLocals.filter((entry) => entry.paths.some((pattern) => likePatternMatches(pattern, path))),
  ),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

const wizardFixtures: Record<string, { type: string; allowedAudiences: HelpAudience[] }> = {
  "edi-run": { type: "trust_provider_edi", allowedAudiences: ["admin"] },
  "enroll-run": { type: "benefit_election_enrollment", allowedAudiences: ["admin", "staff", "worker"] },
  "hours-run": { type: "bao_monthly_hours", allowedAudiences: ["admin", "staff", "employer"] },
  "btu-run": { type: "btu_worker_import", allowedAudiences: ["admin", "staff"] },
};

const resolveWizardContextSpy = vi.fn(
  async (req: express.Request, wizardId: string) => {
    const audience = ((req.headers["x-test-audience"] as string) || "admin") as HelpAudience;
    const record = wizardFixtures[wizardId];
    if (!record || !record.allowedAudiences.includes(audience)) {
      return { wizardType: null, denied: true };
    }
    return { wizardType: record.type, denied: false };
  },
);

let server: http.Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerHelpRoutes(
    app,
    (req, res, next) => (req.headers["x-test-user"] ? next() : void res.sendStatus(401)),
    (policy) => (req, res, next) => {
      if (policy === "admin" && req.headers["x-test-audience"] === "admin") return next();
      res.sendStatus(403);
    },
    { helps: local } as any,
    {
      resolveEffectiveAudience: async (req) => {
        const permsHeader = req.headers["x-test-permissions"];
        if (typeof permsHeader === "string") {
          return deriveHelpAudienceFromPermissions(permsHeader.split(",").filter(Boolean));
        }
        return ((req.headers["x-test-audience"] as string) || "admin") as HelpAudience;
      },
      resolveWizardContext: resolveWizardContextSpy,
    },
  );
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(
  () =>
    new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    ),
);

const asAudience = (audience: HelpAudience) => ({
  "x-test-user": `fixture-${audience}`,
  "x-test-audience": audience,
});
const read = (path: string, audience: HelpAudience = "admin") =>
  fetch(`${base}${path}`, { headers: asAudience(audience) });

describe("contextual audience- and wizard-aware help HTTP routes", () => {
  it("requires sign-in for listing, lookup, preview, and individual built-ins", async () => {
    for (const path of [
      "/api/helps",
      "/api/helps/lookup?path=/config/helps",
      "/api/helps/preview?path=/config/helps&audience=admin",
      "/api/helps/system:help-text-listing",
    ]) {
      expect((await fetch(`${base}${path}`)).status).toBe(401);
    }
  });

  it("derives effective audience by documented precedence: admin -> staff -> employer -> worker -> general", async () => {
    expect(deriveHelpAudienceFromPermissions(["worker", "employer", "staff", "admin"])).toBe("admin");
    expect(deriveHelpAudienceFromPermissions(["worker", "employer", "staff"])).toBe("staff");
    expect(deriveHelpAudienceFromPermissions(["worker", "employer.ledger"])).toBe("employer");
    expect(deriveHelpAudienceFromPermissions(["worker.ledger.pay"])).toBe("worker");
    expect(deriveHelpAudienceFromPermissions([])).toBe("general");

    const workerRes = await fetch(
      `${base}/api/helps/lookup?path=${encodeURIComponent("/workers/example/ledger/accounts")}`,
      { headers: { "x-test-user": "masq-target", "x-test-permissions": "worker,worker.ledger" } },
    );
    const workerBody = await workerRes.json();
    expect(workerBody.audience).toBe("worker");
    expect(workerBody.guide.id).toBe("system:worker-ledger-accounts-self");
  });

  it("distinguishes admin, staff, employer, and worker on shared pages without cross-audience fallback", async () => {
    const adminWorkerLedger = await (await read("/api/helps/lookup?path=/workers/example/ledger/accounts", "admin")).json();
    const staffWorkerLedger = await (await read("/api/helps/lookup?path=/workers/example/ledger/accounts", "staff")).json();
    const workerWorkerLedger = await (await read("/api/helps/lookup?path=/workers/example/ledger/accounts", "worker")).json();
    const employerWorkerLedger = await (await read("/api/helps/lookup?path=/workers/example/ledger/accounts", "employer")).json();

    expect(adminWorkerLedger.guide.id).toBe("system:admin-assisted-worker-payment");
    expect(staffWorkerLedger.guide.id).toBe("system:worker-ledger-accounts-staff");
    expect(workerWorkerLedger.guide.id).toBe("system:worker-ledger-accounts-self");
    expect(employerWorkerLedger.guide).toBeNull();

    const staffLauncher = await (await read("/api/helps/lookup?path=/employers/example/wizards", "staff")).json();
    const employerLauncher = await (await read("/api/helps/lookup?path=/employers/example/wizards", "employer")).json();
    expect(staffLauncher.guide.id).toBe("system:employer-upload-launcher");
    expect(employerLauncher.guide.id).toBe("system:employer-upload-launcher-employer");

    const workerOnConfig = await (await read("/api/helps/lookup?path=/config/helps", "worker")).json();
    expect(workerOnConfig.guide).toBeNull();
  });

  it("selects wizard help strictly by authorized persisted wizard type and never leaks unauthorized runs", async () => {
    const edi = await (await read("/api/helps/lookup?path=/wizards/edi-run", "admin")).json();
    expect(edi.guide.id).toBe("system:fixture-edi-wizard");
    expect(edi.context.wizardType).toBe("trust_provider_edi");

    const enroll = await (await read("/api/helps/lookup?path=/wizards/enroll-run", "worker")).json();
    expect(enroll.guide.id).toBe("system:fixture-enrollment-wizard");
    expect(enroll.context.wizardType).toBe("benefit_election_enrollment");

    const staffHours = await (await read("/api/helps/lookup?path=/wizards/hours-run", "staff")).json();
    expect(staffHours.guide.id).toBe("system:bao-monthly-hours-wizard");

    const employerHours = await (await read("/api/helps/lookup?path=/wizards/hours-run", "employer")).json();
    expect(employerHours.guide.id).toBe("system:bao-monthly-hours-wizard-employer");

    const fallback = await (await read("/api/helps/lookup?path=/wizards/btu-run", "admin")).json();
    expect(fallback.guide.id).toBe("system:shared-wizard-runner");

    const denied = await (await read("/api/helps/lookup?path=/wizards/edi-run", "worker")).json();
    expect(denied.guide).toBeNull();
    expect(denied.context.wizardType).toBeNull();

    const unknown = await (await read("/api/helps/lookup?path=/wizards/does-not-exist", "admin")).json();
    expect(unknown.guide).toBeNull();
    expect(unknown.context.wizardType).toBeNull();
  });

  it("enforces audience restrictions on GET /api/helps and GET /api/helps/:id", async () => {
    const adminList = await (await read("/api/helps", "admin")).json();
    expect(adminList.length).toBe(getAllSystemHelps().length + allLocals.length);
    expect(adminList).toContainEqual({ ...localHelp, source: "config" });

    const workerList = await (await read("/api/helps", "worker")).json();
    for (const entry of workerList) {
      if (entry.source === "system") {
        expect(isAudienceEligible(entry.audiences, "worker")).toBe(true);
      }
    }
    expect(workerList.some((e: any) => e.id === "system:fixture-edi-wizard")).toBe(false);
    expect(workerList.some((e: any) => e.id === "system:admin-assisted-worker-payment")).toBe(false);

    const forbiddenById = await read("/api/helps/system:fixture-edi-wizard", "worker");
    expect(forbiddenById.status).toBe(403);

    const allowedById = await read("/api/helps/system:fixture-edi-wizard", "admin");
    expect(allowedById.status).toBe(200);
  });

  it("preserves local procedures as same-dialog supplements and supports local-only pages without mutation", async () => {
    const withSystem = await (await read("/api/helps/lookup?path=/employers/example/wizards", "staff")).json();
    expect(withSystem.guide.id).toBe("system:employer-upload-launcher");
    expect(withSystem.localSupplements).toEqual([
      {
        id: localHelp.id,
        paths: localHelp.paths,
        summary: localHelp.summary,
        details: localHelp.details,
        source: "config",
      },
    ]);

    const localOnly = await (await read("/api/helps/lookup?path=/custom-org-page/a/b", "worker")).json();
    expect(localOnly.guide.id).toBe(localOnlyHelp.id);
    expect(localOnly.guide.source).toBe("config");
    expect(localOnly.localSupplements).toEqual([]);

    expect(JSON.stringify(allLocals)).toBe(before);
    expect(local.create).not.toHaveBeenCalled();
    expect(local.update).not.toHaveBeenCalled();
    expect(local.delete).not.toHaveBeenCalled();
  });

  it("provides admin-only read-only resolution preview without querying real wizard records", async () => {
    expect((await read("/api/helps/preview?path=/wizards/edi-run&audience=admin", "staff")).status).toBe(403);

    resolveWizardContextSpy.mockClear();
    const res = await read(
      "/api/helps/preview?path=/wizards/edi-run&audience=admin&wizardType=trust_provider_edi",
      "admin",
    );
    expect(res.status).toBe(200);
    const preview = await res.json();
    expect(resolveWizardContextSpy).not.toHaveBeenCalled();
    expect(preview.resolved.guide.id).toBe("system:fixture-edi-wizard");
    expect(preview.resolved.ambiguous).toBe(false);
    expect(preview.competing.some((c: any) => c.id === "system:fixture-enrollment-wizard" && c.status === "outscoped_wizard")).toBe(true);
    expect(preview.competing.some((c: any) => c.id === "system:shared-wizard-runner" && c.status === "fallback_unused")).toBe(true);
  });
});
