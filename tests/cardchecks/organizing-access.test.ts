import { beforeEach, expect, it, vi } from "vitest";
import type { Express } from "express";

// Security regression: moving this cross-component report must not expose its
// reads or settings on a Card-Check-only site. No database or server is needed.
const state = vi.hoisted(() => ({
  components: new Set<string>(),
  role: "staff",
  reads: vi.fn(),
  write: vi.fn(),
}));
vi.mock("../../server/modules/components", () => ({
  requireComponent: (id: string) => (_req: any, res: any, next: any) =>
    state.components.has(id) ? next() : res.status(403).json({ componentId: id }),
}));
vi.mock("../../server/storage", () => ({
  storage: {
    readOnly: { query: async (fn: any) => { state.reads(); return fn({ execute: async () => ({ rows: [] }) }); } },
    variables: {
      getByName: async () => undefined,
      create: (...args: any[]) => state.write(...args),
      update: (...args: any[]) => state.write(...args),
    },
    bargainingUnits: { getAllBargainingUnits: async () => [] },
    employers: { getEmployer: async (id: string) => ({ id, name: "Example school" }) },
  },
}));
vi.mock("@shared/alter", () => ({
  alterHooks: { declare: (hook: any) => hook, run: async () => [] },
}));

import { registerBtuOrganizingRoutes } from "../../server/modules/sitespecific/btu/organizing";

const routes: { method: string; path: string; handlers: any[] }[] = [];
const app = Object.fromEntries(["get", "put"].map(method => [
  method, (path: string, ...handlers: any[]) => routes.push({ method, path, handlers }),
])) as unknown as Express;
const auth = (_req: any, res: any, next: any) =>
  state.role === "anonymous" ? res.status(401).json({}) : next();
const permission = (required: string) => (_req: any, res: any, next: any) =>
  state.role === "admin" || (required === "staff" && state.role === "staff")
    ? next() : res.status(403).json({});
registerBtuOrganizingRoutes(app, auth, permission, permission);

async function invoke(route: typeof routes[number]) {
  const res = { code: 200, body: undefined as any, status(code: number) { this.code = code; return this; }, json(body: any) { this.body = body; return this; } };
  const req = { params: { employerId: "example" }, body: { groups: [], days: 30, buIds: [] } };
  let index = 0;
  const next = (): any => route.handlers[index++]?.(req, res, next);
  await next();
  return res;
}

beforeEach(() => {
  state.reads.mockClear();
  state.write.mockClear();
  state.components.clear();
});

it.each([
  { components: ["cardcheck"] },
  { components: ["sitespecific.btu"] },
  { components: [] },
])("refuses every report and settings endpoint before reading or writing with $components", async ({ components }) => {
  for (const id of components) state.components.add(id);
  state.role = "admin";
  expect(routes).toHaveLength(8);
  for (const route of routes) expect((await invoke(route)).code).toBe(403);
  expect(state.reads).not.toHaveBeenCalled();
  expect(state.write).not.toHaveBeenCalled();
});

it.each(["anonymous", "user", "staff", "admin"])("preserves report and settings authority for %s", async role => {
  state.components.add("cardcheck");
  state.components.add("sitespecific.btu");
  state.role = role;
  for (const route of routes) {
    const expected = role === "anonymous" ? 401
      : role === "user" || (role === "staff" && route.method === "put") ? 403 : 200;
    expect((await invoke(route)).code, `${route.method} ${route.path}`).toBe(expected);
  }
  if (role === "anonymous" || role === "user") expect(state.reads).not.toHaveBeenCalled();
  expect(state.write).toHaveBeenCalledTimes(role === "admin" ? 3 : 0);
});
