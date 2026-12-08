import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sheetCsvHeader, sheetCsvLine, sheetCsvRow } from "../../server/modules/edls/sheets-csv";
import type { EdlsSheetWithRelations } from "../../server/storage/edls/sheets";

const state = vi.hoisted(() => ({
  component: true,
  access: true,
  getPaginated: vi.fn(),
  exportMatching: vi.fn(),
}));

vi.mock("../../../../server/storage", () => ({
  storage: {
    edlsSheets: {
      getPaginated: state.getPaginated,
      exportMatching: state.exportMatching,
    },
  },
}));
vi.mock("../../../../server/modules/components", () => ({
  requireComponent: (id: string) => (_req: unknown, res: any, next: () => void) => {
    expect(id).toBe("edls");
    if (!state.component) return res.status(403).json({ message: "Component disabled" });
    next();
  },
}));
vi.mock("../../../../server/services/access-policy-evaluator", () => ({
  requireAccess: (policy: string) => (_req: unknown, res: any, next: () => void) => {
    if (!state.access) return res.status(403).json({ message: `Denied ${policy}` });
    next();
  },
}));
vi.mock("../../server/modules/edls/supervisor-context", () => ({
  getSupervisorContext: vi.fn(),
  validateSupervisorForSave: vi.fn(),
  getEdlsSettings: vi.fn(),
}));
vi.mock("../../../../server/modules/masquerade", () => ({ getEffectiveUser: vi.fn() }));
vi.mock("../../../../server/services/component/cache", () => ({
  isComponentEnabledSync: () => true,
}));

import { registerEdlsSheetsRoutes } from "../../server/modules/edls/sheets";

const registeredGetOrder: string[] = [];
const routes = new Map<string, any[]>();

beforeAll(() => {
  const app = Object.fromEntries(
    ["get", "post", "put", "patch", "delete"].map(verb => [
      verb,
      (path: string, ...handlers: any[]) => {
        if (verb === "get") {
          registeredGetOrder.push(path);
          routes.set(path, handlers);
        }
      },
    ]),
  );
  registerEdlsSheetsRoutes(
    app as any,
    (req: any, res: any, next: () => void) => (req.user ? next() : res.status(401).end()),
    vi.fn(),
  );
});

beforeEach(() => {
  state.component = true;
  state.access = true;
  state.getPaginated.mockReset().mockResolvedValue({
    data: [],
    total: 0,
    totalWorkerCount: 0,
    totalAssignedCount: 0,
    page: 0,
    limit: 100,
  });
  state.exportMatching.mockReset().mockResolvedValue(undefined);
});

function makeSheet(overrides: Partial<EdlsSheetWithRelations> = {}): EdlsSheetWithRelations {
  return {
    id: "sheet-1",
    employerId: "emp-1",
    departmentId: "dept-1",
    title: "JOB-100",
    ymd: "2026-12-08",
    workerCount: 12,
    status: "lock",
    supervisor: "user-1",
    assignee: "user-2",
    jobGroupId: "jg-1",
    facilityId: "fac-1",
    showStatusId: "ss-1",
    notes: null,
    changed: new Date("2026-12-08T00:00:00Z"),
    notifyWorkers: false,
    data: null,
    department: { id: "dept-1", name: "Audio" },
    jobGroup: { id: "jg-1", name: "Annual Expo" },
    showStatus: { id: "ss-1", name: "Load In" },
    facility: { id: "fac-1", name: "Hall A" },
    supervisorUser: { id: "user-1", firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" },
    assigneeUser: { id: "user-2", firstName: null, lastName: null, email: "grace@example.com" },
    assignedCount: 9,
    ...overrides,
  } as EdlsSheetWithRelations;
}

async function runExport(
  query: Record<string, unknown> = {},
  options: { authenticated?: boolean; backpressureOnSecondWrite?: boolean } = {},
) {
  const { authenticated = true, backpressureOnSecondWrite = false } = options;
  const result = {
    code: 200,
    chunks: [] as string[],
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    varyHeader: "",
    contentType: "",
    attachment: "",
    ended: false,
    destroyed: false,
  };
  let writeCount = 0;
  const listeners = new Map<string, Set<(...args: any[]) => void>>();

  const res: any = {
    headersSent: false,
    destroyed: false,
    status(code: number) { result.code = code; return res; },
    json(body: unknown) { result.body = body; res.headersSent = true; return res; },
    end() { result.ended = true; res.headersSent = true; },
    destroy() { result.destroyed = true; res.destroyed = true; },
    set(key: string, value: string) { result.headers[key] = value; },
    vary(header: string) { result.varyHeader = header; },
    type(mime: string) { result.contentType = mime; },
    attachment(filename: string) { result.attachment = filename; },
    write(chunk: string) {
      res.headersSent = true;
      result.chunks.push(chunk);
      writeCount += 1;
      if (backpressureOnSecondWrite && writeCount === 2) {
        queueMicrotask(() => {
          for (const fn of [...(listeners.get("drain") ?? [])]) fn();
        });
        return false;
      }
      return true;
    },
    once(event: string, fn: (...args: any[]) => void) {
      const set = listeners.get(event) ?? new Set();
      set.add(fn);
      listeners.set(event, set);
      return res;
    },
    off(event: string, fn: (...args: any[]) => void) {
      listeners.get(event)?.delete(fn);
      return res;
    },
  };

  const req = { user: authenticated ? { id: "u1" } : undefined, query };
  const handlers = routes.get("/api/edls/sheets/export")!;
  for (const handler of handlers.slice(0, -1)) {
    let proceed = false;
    await handler(req, res, () => { proceed = true; });
    if (!proceed) return result;
  }
  await handlers.at(-1)(req, res);
  return result;
}

describe("EDLS sheets CSV formatting", () => {
  it("quotes embedded CR/LF and neutralizes spreadsheet formula prefixes", () => {
    expect(sheetCsvLine(['a"b', "line1\nline2", "cr\rbreak", "a,b", null])).toBe(
      '"a""b","line1\nline2","cr\rbreak","a,b",\r\n',
    );
    for (const value of ["=1+1", "+cmd", "-1", "@SUM(A1)", "  =1", "\t=1", "\r=1", "\nplain"]) {
      expect(sheetCsvLine([value]).replace(/^"/, "")).toMatch(/^'/);
    }
  });

  it("outputs separate Workers Assigned and Workers Requested columns in expected order", () => {
    expect(sheetCsvHeader).toEqual([
      "Status",
      "Job Number",
      "Date",
      "Department",
      "Event",
      "Show Status",
      "Facility",
      "Supervisor",
      "Assignee",
      "Workers Assigned",
      "Workers Requested",
    ]);
    expect(sheetCsvRow(makeSheet())).toBe(
      "Scheduled,JOB-100,2026-12-08,Audio,Annual Expo,Load In,Hall A,Ada Lovelace,grace@example.com,9,12\r\n",
    );
  });
});

describe("GET /api/edls/sheets/export", () => {
  it("registers /api/edls/sheets/export before /api/edls/sheets/:id", () => {
    const exportIdx = registeredGetOrder.indexOf("/api/edls/sheets/export");
    const byIdIdx = registeredGetOrder.indexOf("/api/edls/sheets/:id");
    expect(exportIdx).toBeGreaterThanOrEqual(0);
    expect(byIdIdx).toBeGreaterThan(exportIdx);
  });

  it("refuses anonymous, component-disabled, and unauthorized requests before storage", async () => {
    expect((await runExport({}, { authenticated: false })).code).toBe(401);
    state.component = false;
    expect((await runExport()).code).toBe(403);
    state.component = true;
    state.access = false;
    expect((await runExport()).code).toBe(403);
    expect(state.exportMatching).not.toHaveBeenCalled();
  });

  it("validates shared filters before sending CSV headers", async () => {
    expect((await runExport({ dateFrom: "2026-02-30" })).code).toBe(400);
    expect((await runExport({ supervisorId: ["u1", "u2"] })).code).toBe(400);
    expect((await runExport({ changedSince: "not-a-date" })).code).toBe(400);
    expect(state.exportMatching).not.toHaveBeenCalled();
  });

  it("streams batches with backpressure handling and disables shared caching", async () => {
    state.exportMatching.mockImplementation(async (_filters, write) => {
      await write([makeSheet({ id: "s1", title: "JOB-001", assignedCount: 4, workerCount: 5 })]);
      await write([makeSheet({ id: "s2", title: "JOB-002", assignedCount: 2, workerCount: 3 })]);
    });

    const response = await runExport(
      { dateFrom: "2026-12-01", dateTo: "2026-12-08", title: "  JOB  " },
      { backpressureOnSecondWrite: true },
    );

    expect(response.code).toBe(200);
    expect(response.headers["Cache-Control"]).toBe("private, no-store");
    expect(response.varyHeader).toBe("Cookie");
    expect(response.contentType).toBe("text/csv");
    expect(response.attachment).toBe("edls-sheets-2026-12-01-to-2026-12-08.csv");
    expect(response.ended).toBe(true);
    expect(state.exportMatching).toHaveBeenCalledWith(
      expect.objectContaining({ dateFrom: "2026-12-01", dateTo: "2026-12-08", title: "JOB" }),
      expect.any(Function),
    );
    const csv = response.chunks.join("");
    expect(csv).toContain("Status,Job Number,Date,Department,Event,Show Status,Facility,Supervisor,Assignee,Workers Assigned,Workers Requested\r\n");
    expect(csv).toContain("JOB-001,2026-12-08");
    expect(csv).toContain("JOB-002,2026-12-08");
  });

  it("destroys the response cleanly on mid-stream failure after headers are sent", async () => {
    state.exportMatching.mockRejectedValue(new Error("DB connection lost"));

    const response = await runExport();
    expect(response.destroyed).toBe(true);
    expect(response.ended).toBe(false);
  });
});
