import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reconcileOrphaned: vi.fn(),
  listRunning: vi.fn(),
  listHistory: vi.fn(),
  get: vi.fn(),
  checkAccessInline: vi.fn(),
}));
vi.mock("../server/storage", () => ({
  storage: {
    jobRuns: {
      reconcileOrphaned: mocks.reconcileOrphaned,
      listRunning: mocks.listRunning,
      listHistory: mocks.listHistory,
      get: mocks.get,
    },
  },
}));
vi.mock("../server/services/access-policy-evaluator", () => ({
  checkAccessInline: mocks.checkAccessInline,
  buildContext: async () => ({ user: null }),
}));
vi.mock("../server/services/job-runs", () => ({
  cancelLocalJobRun: vi.fn(),
  getJobRunAccessChecker: () => undefined,
}));

import { registerJobRunRoutes } from "../server/modules/system/job-runs";

const routes = new Map<string, Function>();
registerJobRunRoutes(
  {
    get: (path: string, ...handlers: Function[]) => routes.set(`GET ${path}`, handlers.at(-1)!),
    post: (path: string, ...handlers: Function[]) => routes.set(`POST ${path}`, handlers.at(-1)!),
  } as any,
  ((_req: any, _res: any, next: any) => next()) as any,
  () => ((_req: any, _res: any, next: any) => next()) as any,
);

async function request(methodPath: string, query = {}, params = { id: "run-1" }) {
  const res = {
    statusCode: 200,
    body: null as any,
    headers: {} as Record<string, string>,
    set(key: string, value: string) { this.headers[key] = value; return this; },
    status(code: number) { this.statusCode = code; return this; },
    json(body: any) { this.body = body; return this; },
  };
  await routes.get(methodPath)!({ query, params }, res);
  return res;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.reconcileOrphaned.mockResolvedValue(0);
  mocks.listRunning.mockResolvedValue([]);
  mocks.listHistory.mockResolvedValue({ entries: [], total: 0, page: 1, pageSize: 25, totalPages: 0 });
  mocks.checkAccessInline.mockResolvedValue({ granted: true });
});

describe("filtered job-runs routes (including cron job history)", () => {
  it("passes pluginKind and pluginId filters to both running and history queries", async () => {
    const running = [{ id: "run-active", status: "running" }];
    const history = {
      entries: Array.from({ length: 25 }, (_, i) => ({ id: `run-${i}` })),
      total: 40,
      page: 2,
      pageSize: 25,
      totalPages: 2,
    };
    mocks.listRunning.mockResolvedValue(running);
    mocks.listHistory.mockResolvedValue(history);

    const res = await request("GET /api/job-runs", {
      pluginKind: "cron",
      pluginId: "example-job",
      status: "success",
      page: "2",
      pageSize: "25",
    });

    expect(res.statusCode).toBe(200);
    expect(mocks.listRunning).toHaveBeenCalledWith({
      kind: undefined,
      pluginKind: "cron",
      pluginId: "example-job",
      configurationId: undefined,
    });
    expect(mocks.listHistory).toHaveBeenCalledWith({
      page: 2,
      pageSize: 25,
      status: "success",
      pluginKind: "cron",
      pluginId: "example-job",
    });
    expect(res.body).toEqual({ running, history });
  });

  it.each(["0", "-1", "1.5", "NaN", "1000001"])("rejects invalid page %s", async (page) => {
    const res = await request("GET /api/job-runs", {
      pluginKind: "cron",
      pluginId: "example-job",
      page,
    });
    expect(res.statusCode).toBe(400);
    expect(mocks.listHistory).not.toHaveBeenCalled();
  });

  it("returns 404 when a requested job run does not exist", async () => {
    mocks.get.mockResolvedValue(null);
    const res = await request("GET /api/job-runs/:id", {}, { id: "missing" });
    expect(res.statusCode).toBe(404);
  });

  it("returns full output for a matching job run", async () => {
    const run = { id: "run-1", pluginKind: "cron", pluginId: "example-job", status: "success", output: "full details" };
    mocks.get.mockResolvedValue(run);
    const res = await request("GET /api/job-runs/:id", {}, { id: "run-1" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(run);
  });
});
