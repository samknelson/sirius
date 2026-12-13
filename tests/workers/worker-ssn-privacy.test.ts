import { EventEmitter } from "node:events";
import type { Express, RequestHandler } from "express";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { alterHooks } from "../../shared/alter";
import viewPolicy, { workerViewGrantHook } from "../../shared/access-policies/worker/view";
import minePolicy from "../../shared/access-policies/worker/mine";
import editPolicy from "../../shared/access-policies/worker/edit";
import type { PolicyContext } from "../../shared/access-policies";
import { registerWorkerDetailRoute, registerWorkerSsnRevealRoute, savePublicWorkerSsn } from "../../server/modules/workers/public-record";
import { registerWorkerExportRoute } from "../../server/modules/workers/export";
import { workerExportPlanHook } from "../../server/modules/workers/export-extensions";
import { stripWorkerData, toPublicWorker, toPublicWorkerListRow } from "../../server/storage/workers/row-projection";
import { SAVED_SSN, WORKER_SSN_VIEW_PERMISSION } from "../../shared/utils/worker-ssn";
import { workerRecordHelp } from "../../server/help/system/worker-records";
import { likePatternMatches } from "../../server/help/path-match";
import { sanitizeHtml } from "../../shared/utils/html";

// Deliberately invalid SSA area. Never use production identities in privacy checks.
const fixture = Object.freeze({
  id: "synthetic-worker", contactId: "synthetic-contact", ssn: "000000042",
  given: "Synthetic", family: "Worker", data: { private: "not-for-browser" },
});
const audiences = {
  anonymous: [], readonly: ["workers.view"], staff: ["staff"], own: ["worker"],
  component: ["synthetic.component"], admin: ["admin", "staff", "workers.view", "workers.ssn"],
  searchOnly: ["workers.ssn"], otherWorker: ["worker"],
  ssnViewer: ["staff", WORKER_SSN_VIEW_PERMISSION],
  ssnViewerNoAccess: [WORKER_SSN_VIEW_PERMISSION],
} as const;
type Audience = keyof typeof audiences;

function context(audience: Audience): PolicyContext {
  const ctx = {
    entityId: fixture.id,
    hasPermission: async (key: string) => (audiences[audience] as readonly string[]).includes(key),
    getUserWorker: async () => ({ id: audience === "otherWorker" ? "other-worker" : fixture.id }),
    checkPolicy: async () => Boolean((await minePolicy.evaluate!(ctx)).granted),
  } as unknown as PolicyContext;
  return ctx;
}

beforeAll(() => {
  alterHooks.register(workerExportPlanHook, {
    id: "synthetic.export-column", description: "Verify extension records are public",
    component: "synthetic", priority: 0, metadata: {},
    alter: plan => ({
      ...plan,
      columns: [...plan.columns, { header: "Privacy probe", format: record => {
        expect(record).not.toHaveProperty("ssn");
        expect(record).not.toHaveProperty("data");
        return "safe";
      } }],
    }),
  });
  alterHooks.register(workerViewGrantHook, {
    id: "synthetic.worker-view", description: "Synthetic component-scoped viewer",
    component: "synthetic", priority: 0, metadata: { requirements: [{ permission: "synthetic.component" }] },
    alter: async (prior, { ctx }) => await ctx.hasPermission("synthetic.component")
      ? { granted: true, reason: "Synthetic component access" } : prior,
  });
  alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
});

/** Invoke registered HTTP handlers without a server, socket, database, or real identity. */
function captureRoutes() {
  const routes = new Map<string, RequestHandler[]>();
  const app = {
    get: (path: string, ...handlers: RequestHandler[]) => routes.set(`GET ${path}`, handlers),
    post: (path: string, ...handlers: RequestHandler[]) => routes.set(`POST ${path}`, handlers),
  } as unknown as Express;
  return { app, routes };
}

async function invoke(handlers: RequestHandler[], audience: Audience, method = "GET", body: object = {}) {
  const req: any = { audience, method, body, query: {}, params: { id: fixture.id } };
  const res: any = new EventEmitter();
  res.statusCode = 200;
  res.chunks = "";
  res.status = (status: number) => { res.statusCode = status; return res; };
  res.json = (value: unknown) => { res.body = value; return res; };
  res.setHeader = () => {};
  res.flushHeaders = () => { res.headersSent = true; };
  res.write = (value: string) => { res.chunks += value; return true; };
  res.end = () => { res.writableEnded = true; res.emit("finish"); };
  for (const handler of handlers) {
    let next = false;
    await handler(req, res, () => { next = true; });
    if (!next) break;
  }
  return res;
}

const auth: RequestHandler = (req: any, res, next) =>
  req.audience === "anonymous" ? void res.status(401).json({ message: "Sign in" }) : next();
const permission = (key: string): RequestHandler => async (req: any, res, next) =>
  await context(req.audience).hasPermission(key) ? next() : void res.status(403).json({ message: "Denied" });

describe("worker SSN disclosure boundary", () => {
  it.each(Object.keys(audiences) as Audience[])("protects the real detail handler for %s", async audience => {
    const { app, routes } = captureRoutes();
    const getWorker = vi.fn(async () => fixture);
    registerWorkerDetailRoute(app, (() => async (req: any, res: any, next: any) => {
      if (audience === "anonymous") return res.status(401).json({ message: "Sign in" });
      return (await viewPolicy.evaluate!(context(req.audience))).granted
        ? next() : res.status(403).json({ message: "Denied" });
    }) as any, {
      workers: { getWorker, updateWorkerSSN: vi.fn() },
      contacts: { getContact: vi.fn(async () => ({ given: "Synthetic", family: "Worker" })) },
    } as any);
    const res = await invoke(routes.get("GET /api/workers/:id")!, audience);
    const allowed = ["readonly", "staff", "own", "component", "admin", "ssnViewer"].includes(audience);
    expect(res.statusCode).toBe(allowed ? 200 : audience === "anonymous" ? 401 : 403);
    expect(JSON.stringify(res.body)).not.toContain(fixture.ssn);
    if (allowed) {
      expect(res.body).toMatchObject({ id: fixture.id, ssn: SAVED_SSN, firstName: "Synthetic" });
      expect(res.body).not.toHaveProperty("data");
    } else expect(getWorker).not.toHaveBeenCalled();
  });

  it.each(Object.keys(audiences) as Audience[])("reveals unmasked SSN only with workers.ssn.view + worker.view for %s", async audience => {
    const { app, routes } = captureRoutes();
    const getWorker = vi.fn(async () => fixture);
    const headers: Record<string, string> = {};
    registerWorkerSsnRevealRoute(
      app,
      (() => async (req: any, res: any, next: any) => {
        if (audience === "anonymous") return res.status(401).json({ message: "Sign in" });
        return (await viewPolicy.evaluate!(context(req.audience))).granted
          ? next() : res.status(403).json({ message: "Denied" });
      }) as any,
      (key: string) => async (req: any, res: any, next: any) => {
        if (req.audience === "anonymous") return res.status(401).json({ message: "Sign in" });
        return (await context(req.audience).hasPermission(key))
          ? next() : res.status(403).json({ message: "Denied" });
      },
      { workers: { getWorker, updateWorkerSSN: vi.fn() } } as any,
    );
    const handlers = routes.get("GET /api/workers/:id/ssn")!;
    const req: any = { audience, method: "GET", body: {}, query: {}, params: { id: fixture.id } };
    const res: any = new EventEmitter();
    res.statusCode = 200;
    res.status = (status: number) => { res.statusCode = status; return res; };
    res.json = (value: unknown) => { res.body = value; return res; };
    res.setHeader = (k: string, v: string) => { headers[k.toLowerCase()] = v; };
    for (const handler of handlers) {
      let next = false;
      await handler(req, res, () => { next = true; });
      if (!next) break;
    }
    const allowed = audience === "ssnViewer";
    expect(res.statusCode).toBe(allowed ? 200 : audience === "anonymous" ? 401 : 403);
    if (allowed) {
      expect(res.body).toEqual({ ssn: "000-00-0042" });
      expect(headers["cache-control"]).toBe("private, no-store");
    } else {
      expect(JSON.stringify(res.body)).not.toContain(fixture.ssn);
      expect(JSON.stringify(res.body)).not.toContain("000-00-0042");
      expect(getWorker).not.toHaveBeenCalled();
    }
  });

  it("preserves internal identity reads while projecting public lists and writes", () => {
    expect(stripWorkerData(fixture).ssn).toBe(fixture.ssn);
    expect(toPublicWorkerListRow(fixture)).not.toHaveProperty("ssn");
    expect(toPublicWorkerListRow(fixture)).not.toHaveProperty("data");
    expect(toPublicWorker(fixture).ssn).toBe(SAVED_SSN);
    expect(toPublicWorker({ ...fixture, ssn: null }).ssn).toBeNull();
    expect(toPublicWorker({ ...fixture, ssn: "000-00-0042" }).ssn).toBe(SAVED_SSN);
    expect(fixture.ssn).toBe("000000042");
  });

  it("keeps ownership editing separate from viewing and preserves unchanged masks", async () => {
    expect((await editPolicy.evaluate!(context("own"))).granted).toBe(true);
    expect((await editPolicy.evaluate!(context("readonly"))).granted).toBe(false);
    expect((await editPolicy.evaluate!(context("otherWorker"))).granted).toBe(false);
    const workers: any = {
      getWorker: vi.fn(async () => fixture),
      updateWorkerSSN: vi.fn(async (_id, ssn) => ({ ...fixture, ssn })),
    };
    expect((await savePublicWorkerSsn(workers, fixture.id, SAVED_SSN))?.ssn).toBe(SAVED_SSN);
    expect(workers.updateWorkerSSN).not.toHaveBeenCalled();
    expect((await savePublicWorkerSsn(workers, fixture.id, "000000043"))?.ssn).toBe(SAVED_SSN);
    expect(workers.updateWorkerSSN).toHaveBeenLastCalledWith(fixture.id, "000000043");
    expect((await savePublicWorkerSsn(workers, fixture.id, ""))?.ssn).toBeNull();
    expect(workers.updateWorkerSSN).toHaveBeenLastCalledWith(fixture.id, "");
    workers.getWorker.mockResolvedValue(undefined);
    expect(await savePublicWorkerSsn(workers, fixture.id, SAVED_SSN)).toBeUndefined();
  });

  it.each(Object.keys(audiences) as Audience[])("protects every CSV request variant for %s", async audience => {
    const { app, routes } = captureRoutes();
    const getBatch = vi.fn(async () => ({ rows: [fixture], nextCursor: null }));
    registerWorkerExportRoute(app, auth, permission, {
      workers: { getWorkersForExportBatch: getBatch },
      workerIds: { getShowOnListsIdTypes: async () => [], getWorkerIdsForListByWorkerIds: async () => [] },
      employers: { getByIds: async () => [] }, getMemberStatusOptions: async () => [],
    } as any);
    for (const [method, ssn] of [["GET", undefined], ["POST", ""], ["POST", "000000042"], ["POST", "0042"]]) {
      getBatch.mockClear();
      const res = await invoke(routes.get(`${method} /api/workers/export`)!, audience, method, { ssn });
      const allowed = audience === "admin" || (audience === "staff" || audience === "ssnViewer") && method === "GET";
      const invalidBlankFilter = allowed && method === "POST" && ssn === "";
      expect(res.statusCode).toBe(invalidBlankFilter ? 400 : allowed ? 200 : audience === "anonymous" ? 401 : 403);
      expect(res.chunks).not.toContain("SSN");
      expect(res.chunks).not.toContain(fixture.ssn);
      expect(res.chunks).not.toContain("000-00-0042");
      if (allowed && !invalidBlankFilter) {
        expect(res.chunks).toContain("Synthetic");
        expect(res.chunks).toContain("safe");
      }
      else expect(getBatch).not.toHaveBeenCalled();
    }
  });

  it("keeps the shipped SSN help on the directory and identity pages", () => {
    const directory = workerRecordHelp.find(entry => entry.id === "system:worker-directory")!;
    const identity = workerRecordHelp.find(entry => entry.id === "system:worker-identity")!;
    expect(directory.paths.some(pattern => likePatternMatches(pattern, "/workers"))).toBe(true);
    expect(identity.paths.some(pattern => likePatternMatches(pattern, "/workers/synthetic-worker/ids"))).toBe(true);
    for (const entry of [directory, identity]) {
      expect(entry.paths.some(pattern => likePatternMatches(pattern, "/employers"))).toBe(false);
      expect(entry.paths.some(pattern => likePatternMatches(pattern, "/workers/synthetic-worker/email"))).toBe(false);
      const clean = sanitizeHtml(entry.details!, "rich-document");
      expect(clean).toContain("SSN");
      expect(clean).toContain("<h3>");
      expect(clean).not.toContain(fixture.ssn);
    }
    expect(directory.details).toContain("omit the SSN column");
    expect(identity.details).toContain("masked value unchanged");
  });
});
