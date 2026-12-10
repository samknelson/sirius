import { beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import { QueryBuilder, pgTable, text, date } from "drizzle-orm/pg-core";
import { eq } from "drizzle-orm";

const state = vi.hoisted(() => ({
  dispatch: true, debug: true, admin: true, signedIn: true,
  builder: vi.fn(),
}));
vi.mock("../../../server/storage/dispatch/eligible-workers", () => ({
  buildEligibleWorkersQuery: state.builder,
}));
vi.mock("@shared/schema", () => {
  const contacts = pgTable("contacts", { displayName: text("display_name") });
  const workerDispatchStatus = pgTable("worker_dispatch_status", { seniorityDate: date("seniority_date") });
  return { contacts, workerDispatchStatus };
});
vi.mock("../../../server/modules/components", () => ({
  requireComponent: (id: "dispatch" | "debug") => (_req: unknown, res: any, next: () => void) =>
    state[id] ? next() : res.status(403).json({ componentId: id }),
}));
vi.mock("../../../server/services/access-policy-evaluator", () => ({
  requireAccess: (permission: string) => {
    expect(permission).toBe("admin");
    return (_req: unknown, res: any, next: () => void) =>
      !state.signedIn ? res.status(401).json({}) : !state.admin ? res.status(403).json({}) : next();
  },
}));

import { registerSqlRoutes } from "../../../server/modules/dispatch/eligible-workers-sql";
import { eligibleWorkersSql } from "../../../server/storage/dispatch/eligible-workers-sql";
import { contacts, workerDispatchStatus } from "@shared/schema";

function fixture() {
  return {
    finalQuery: new QueryBuilder().select({ name: contacts.displayName })
      .from(contacts).innerJoin(workerDispatchStatus, eq(contacts.displayName, "fixture-only")).$dynamic(),
    appliedConditions: [{ pluginId: "fixture-only", condition: { type: "test" } }],
  };
}
beforeEach(() => {
  state.dispatch = state.debug = state.admin = state.signedIn = true;
  state.builder.mockReset().mockImplementation(async () => fixture());
});
async function request(query = {}) {
  let handlers: any[] = [];
  registerSqlRoutes({ get: (path: string, ...chain: any[]) => {
    expect(path).toBe("/api/dispatch-jobs/:id/eligible-workers-sql");
    handlers = chain;
  } } as any);
  const res = { statusCode: 200, body: undefined as any,
    status(code: number) { this.statusCode = code; return this; },
    json(body: unknown) { this.body = body; return this; } };
  const req = { params: { id: "fixture-job" }, query };
  const run = async (index: number): Promise<void> => {
    if (!handlers[index]) return;
    let continuation: Promise<void> | undefined;
    await handlers[index](req, res, () => { continuation = run(index + 1); });
    await continuation;
  };
  await run(0);
  return res;
}
it.each(["dispatch", "debug", "admin", "signedIn"] as const)("refuses SQL before building it when %s is unavailable", async gate => {
  state[gate] = false;
  const response = await request();
  expect(response.statusCode).toBe(gate === "signedIn" ? 401 : 403);
  expect(state.builder).not.toHaveBeenCalled();
});
it("keeps response shape, filtering, pagination defaults, limits and parameterized SQL", async () => {
  const response = await request({ siriusId: "  42 ", name: " Ada ", limit: "900", offset: "7" });
  expect(response.statusCode).toBe(200);
  expect(state.builder).toHaveBeenCalledWith("fixture-job", { siriusId: "42", name: "Ada" });
  expect(response.body).toEqual({
    sql: 'select "contacts"."display_name" from "contacts" inner join "worker_dispatch_status" on "contacts"."display_name" = $1 order by "worker_dispatch_status"."seniority_date" ASC NULLS LAST, "contacts"."display_name" limit $2 offset $3',
    params: ["fixture-only", 500, 7],
    appliedConditions: fixture().appliedConditions,
  });
  expect((await request()).body.params).toEqual(["fixture-only", 100]);
});
it("preserves missing-job and internal-error responses", async () => {
  state.builder.mockResolvedValueOnce(null);
  expect(await request()).toMatchObject({ statusCode: 404, body: { message: "Job not found" } });
  state.builder.mockRejectedValueOnce(new Error("private detail"));
  expect(await request()).toMatchObject({ statusCode: 500, body: { message: "Failed to fetch eligible workers SQL" } });
});
it("keeps null results and compiler logic identical to the pre-move implementation", async () => {
  state.builder.mockResolvedValueOnce(null);
  expect(await eligibleWorkersSql("missing", 100, 0, {})).toBeNull();
  const old = execFileSync("git", ["show", "f7e4f182575a:components/debug/server/storage/eligible-workers.ts"], { encoding: "utf8" });
  const current = readFileSync("server/storage/dispatch/eligible-workers-sql.ts", "utf8");
  expect(current.slice(current.indexOf("export async function"))).toBe(old.slice(old.indexOf("export async function")));
  const oldRoute = execFileSync("git", ["show", "f7e4f182575a:components/debug/server/modules/eligible-workers-sql.ts"], { encoding: "utf8" });
  const newRoute = readFileSync("server/modules/dispatch/eligible-workers-sql.ts", "utf8");
  expect(newRoute.slice(newRoute.indexOf("export function"))).toBe(oldRoute.slice(oldRoute.indexOf("export function")));
});
it("builds the Debug-owned startup graph with Dispatch implementation imports forbidden", async () => {
  const result = await build({
    entryPoints: ["components/debug/server/startup.ts"], bundle: true, write: false,
    platform: "node", format: "esm", metafile: true, packages: "external",
    plugins: [{ name: "absent-dispatch-boundary", setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => {
        if (!args.importer) return;
        if (/dispatch/.test(args.path)) throw new Error(`Dispatch source absent: ${args.path}`);
        // Core host contracts remain installed; only Debug's owned graph is under test.
        if (!args.path.startsWith(".") || args.path.includes("/server/") && !args.path.startsWith("./"))
          return { path: args.path, external: true };
        return undefined;
      });
    } }],
  });
  expect(Object.keys(result.metafile!.inputs).sort()).toEqual([
    "components/debug/server/modules/event-bus-introspect.ts",
    "components/debug/server/saml.ts", "components/debug/server/startup.ts",
  ]);
  const jobs = readFileSync("server/modules/dispatch/jobs.ts", "utf8");
  expect(jobs).toContain('import { registerSqlRoutes } from "./eligible-workers-sql"');
  expect(jobs).toContain("registerSqlRoutes(app);");
});
