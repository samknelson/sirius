/**
 * Small parser probes, no application imports or DB fixtures. These protect
 * against false-clean audits: different verbs and unresolved chains must not
 * silently become consumed/mounted.
 */
import { describe, expect, it } from "vitest";
import { analyze } from "../../scripts/dev/route-consumers/analyze";
import { match } from "../../scripts/dev/route-consumers/consumers";
import { renderReport } from "../../scripts/dev/route-consumers/report";
import { runAudit } from "../../scripts/tools/audit-routes";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function fixture(extra: Record<string, string>, registration = "registerRoutes(app)") {
  return analyze("/nonexistent-route-audit-fixture", new Map(Object.entries({
    "server/index.ts": `import { bootstrapApp } from "./app-init"; bootstrapApp(app);`,
    "server/app-init.ts": `import { registerRoutes } from "./routes"; export function bootstrapApp(app: Express) { ${registration}; }`,
    "server/routes.ts": `export function registerRoutes(app: Express) { app.get("/api/items", handler); app.post("/api/items", handler); }`,
    "client/src/lib/queryClient.ts": `export function apiRequest(method: string, url: string) { return fetch(url, {method}); }`,
    ...extra,
  })));
}
describe("route consumer syntax audit", () => {
  it("matches HTTP verbs, query execution keys, and not invalidations or declaration strings", () => {
    const a = fixture({
      "client/src/pages/list.tsx": `
        const unrelated = "/api/items";
        useQuery({queryKey:["/api/items"]});
        queryClient.invalidateQueries({queryKey:["/api/invalidate-only"]});
        useQuery({queryKey:["/api/custom-only"], queryFn: () => other()});
      `,
      "server/routes.ts": `export function registerRoutes(app: Express) {
        app.get("/api/items", h); app.post("/api/items", h);
        app.get("/api/invalidate-only", h); app.get("/api/custom-only", h);
      }`,
    });
    expect(a.routes.find(r => r.path === "/api/items" && r.method === "GET")?.classification).toBe("consumer-exact");
    expect(a.routes.find(r => r.path === "/api/items" && r.method === "POST")?.classification).toBe("no-consumer");
    expect(a.routes.filter(r => r.classification === "no-consumer")).toHaveLength(3);
    expect(a.routes.every(r => r.registration === "mounted")).toBe(true);
  });
  it("resolves constants, imports, aliases, templates, helper arguments and mounted routers", () => {
    const a = fixture({
      "shared/paths.ts": `export const BASE = "/api/items"; export const child = (id: string) => BASE + "/" + id;`,
      "server/routes.ts": `import {BASE} from "../shared/paths";
        export function registerRoutes(app: Express) {
          const router = Router(); router.get("/:id", h); app.use(BASE, router);
          app.route("/api/chained").get(h).post(h);
        }`,
      "client/src/pages/list.tsx": `import {child} from "../../../shared/paths";
        import {apiRequest as request} from "../lib/queryClient";
        request("GET", child(itemId)); request("POST", "/api/chained");
      `,
    });
    const mounted = a.routes.find(r => r.path === "/api/items/:id");
    expect(mounted?.registration).toBe("mounted");
    expect(mounted?.classification).toBe("consumer-possible");
    expect(mounted?.registrationEvidence.some(e => e.expression.includes("app.use"))).toBe(true);
    expect(a.routes.find(r => r.path === "/api/chained" && r.method === "GET")?.classification).toBe("no-consumer");
    expect(a.routes.find(r => r.path === "/api/chained" && r.method === "POST")?.classification).toBe("consumer-exact");
  });
  it("keeps test-only, unmounted, external and unresolved declarations separate", () => {
    const a = fixture({
      "server/routes.ts": `export function registerRoutes(app: Express) {
        app.get("/api/test-only", h); app.get(dynamicPath, h);
        const router = Router(); router.get("/lost", h);
      }
      export function neverCalled(app: Express) { app.get("/api/unused", h); }`,
      "tests/example.test.ts": `fetch("/api/test-only"); app.get("/api/fixture-not-production", h);`,
      "server/auth/providers/saml.ts": `class Provider { setup(app: Express) { app.post(callbackPath, h); } }`,
    });
    expect(a.routes.find(r => r.path === "/api/test-only")?.classification).toBe("secondary-only");
    expect(a.routes.find(r => r.path === "/api/unused")?.registration).toBe("unmounted");
    expect(a.routes.find(r => r.pathExpression === '"/lost"')?.registration).toBe("unresolved");
    expect(a.routes.find(r => r.pathExpression === "dynamicPath")?.classification).toBe("unresolved");
    expect(a.routes.find(r => r.pathExpression === "callbackPath")?.classification).toBe("external-entry");
    expect(a.routes.some(r => r.path === "/api/fixture-not-production")).toBe(false);
  });
  it("distinguishes component browser declarations from navigation offers and generic projections", () => {
    const a = fixture({
      "client/src/App.tsx": `<Route path="/page" component={Page}/>; <Route path={route.path}/>; <Route component={Fallback}/>;`,
      "components/example/client/contributions.tsx": `export const contributions = {
        routes: [{path:"/component/:id", page:Page}], navigation:[{item:{path:"/page", label:"Page"}}]
      };`,
    });
    expect(a.routes.find(r => r.path === "/page")?.classification).toBe("consumer-exact");
    const c = a.routes.find(r => r.path === "/component/:id");
    expect(c?.registration).toBe("unresolved"); // no manifest in this synthetic root
    expect(c?.consumers).toEqual([]);
    expect(a.routes.filter(r => r.kind === "page")).toHaveLength(2);
  });
  it("reads physical manifest client ownership and shared tab templates without generated lists", () => {
    const root = mkdtempSync(join(tmpdir(), "route-audit-"));
    try {
      mkdirSync(join(root, "components/example"), { recursive: true });
      const a = analyze(root, new Map(Object.entries({
        "server/index.ts": 'import {bootstrapApp} from "./app-init"; bootstrapApp(app);',
        "server/app-init.ts": 'import {registerRoutes} from "./routes"; export function bootstrapApp(app: Express) {registerRoutes(app);}',
        "server/routes.ts": 'export function registerRoutes(app: Express) {for(const c of componentStartups) c.registerRoutes?.(app);}',
        "client/src/App.tsx": `componentBrowserContributions.flatMap(p=>p.routes??[]).map(({path,page:Page})=><Route path={path}><Page/></Route>);`,
        "components/example/component.json": '{"client":"client.tsx","contributions":"shared.ts","startup":"startup.ts"}',
        "components/example/client.tsx": `export const contributions = {routes:[{path:"/example/:id/edit",page:Page}]};`,
        "components/example/shared.ts": `export const tabs = [{hrefTemplate:"/example/{id}/edit",label:"Edit"}];`,
        "components/example/startup.ts": `export function registerRoutes(app: Express) {app.get("/api/example", h);}`,
      })));
      expect(a.routes.find(r => r.kind === "page")?.registration).toBe("mounted");
      expect(a.routes.find(r => r.kind === "page")?.classification).toBe("consumer-possible");
      expect(a.routes.find(r => r.kind === "http")?.registration).toBe("mounted");
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
  it("does not invent crossed verbs/paths for correlated conditions and expands array declarations", () => {
    const a = fixture({
      "server/routes.ts": `export function registerRoutes(app: Express) {
        const base = "/api/defaults";
        for (const preview of [false,true]) app[preview ? "post" : "put"](preview ? base + "/preview" : base, h);
        app.get(["/go/:id", "/api/go/:id"], h);
      }`,
    });
    expect(a.routes.map(r => [r.method, r.path])).toEqual([
      ["PUT", "/api/defaults"], ["POST", "/api/defaults/preview"], ["GET", "/api/go/:id"], ["GET", "/go/:id"],
    ]);
  });
  it("serializes path-segment query keys, ignores search objects and rejects broad wildcard proof", () => {
    const a = fixture({
      "server/routes.ts": `export function registerRoutes(app: Express) {
        app.get("/api/items/:id", h); app.get("/api/search", h); app.post("/api/search", h);
      }`,
      "client/src/query.ts": `useQuery({queryKey:["/api/items", itemId]}); useQuery({queryKey:["/api/search", {q:"x"}]});`,
    });
    expect(a.routes.find(r => r.path === "/api/items/:id")?.classification).toBe("consumer-possible");
    expect(a.routes.find(r => r.path === "/api/search" && r.method === "GET")?.classification).toBe("consumer-exact");
    expect(a.routes.find(r => r.path === "/api/search" && r.method === "POST")?.classification).toBe("no-consumer");
    expect(match("/api/items/:id", "/{?}")).toBeUndefined();
    expect(match("/api/items/:id", "/api/*")).toBeUndefined();
    expect(match("/api/items/:id", "/api/other/123")).toBeUndefined();
  });
  it("follows one request-wrapper hop without turning opaque fetch options into GET proof", () => {
    const a = fixture({
      "client/src/wrapper.ts": `export async function download(url:string, request:typeof fetch=fetch) {return request(url,{method:"POST"});}`,
      "client/src/page.ts": `import {download as run} from "./wrapper"; run("/api/items"); fetch("/api/items", options);`,
    });
    const post = a.routes.find(r => r.path === "/api/items" && r.method === "POST");
    expect(post?.classification).toBe("consumer-exact");
    const get = a.routes.find(r => r.path === "/api/items" && r.method === "GET");
    expect(get?.classification).toBe("consumer-possible");
  });
  it("has deterministic data and reconciled report counts", () => {
    const files = { "client/src/query.ts": 'fetch("/api/items")' };
    const a = fixture(files), b = fixture(files);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(Object.values(a.summary.classification).reduce((n, c) => n + c, 0)).toBe(a.routes.length);
    expect(Object.values(a.summary.registration).reduce((n, c) => n + c, 0)).toBe(a.routes.length);
    const metadata = { date: "2026-12-05", revision: "fixture", sourceDigest: "fixture", scannerSources: [], workingTreeChanges: [] };
    expect(renderReport(a, metadata)).toBe(renderReport(b, metadata));
    expect(() => fixture({ "server/routes.ts": "export function registerRoutes(app: Express) {" })).toThrow("Parse failure");
    expect(() => runAudit("/nonexistent-route-audit-fixture")).toThrow("Required source entry missing");
  });
});
