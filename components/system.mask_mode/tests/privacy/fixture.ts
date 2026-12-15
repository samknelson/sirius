import express from "express";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import { MASK_MODE_COMPONENT_ID, MASK_MODE_PERMISSION } from "../../shared/component";

export const CANARY = "FictionalSurname";
export const RAW = {
  family: CANARY, given: "Morgan", ssn: "123-45-6789",
  siriusId: 987654321, value: "ABC-12345", email: "morgan@example.invalid",
};

/** Fictional data only; no database, providers, vendor calls, or Mask Mode server routes. */
export async function startPrivacyFixture({ extraComponents = [] }: { extraComponents?: string[] } = {}) {
  const rows = new Map<string, any>([
    ["presenter", { passport: { user: { dbUser: { id: "fixture-admin" } } } }],
    ["other", { passport: { user: { dbUser: { id: "fixture-other" } } } }],
    ["nonadmin", { passport: { user: { dbUser: { id: "fixture-staff" } } } }],
  ]);
  const permissionsByUser = new Map<string, string[]>([
    ["fixture-admin", ["staff", "admin", MASK_MODE_PERMISSION]],
    ["fixture-other", ["staff", MASK_MODE_PERMISSION]],
    ["fixture-staff", ["staff"]],
  ]);
  const controls = {
    enabled: true,
    effects: 0,
    maskModeRequests: 0,
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const sid = /(?:^|;\s*)fixture=([^;]+)/.exec(req.get("cookie") ?? "")?.[1] ?? "anonymous";
    (req as any).sessionID = sid;
    (req as any).session = structuredClone(rows.get(sid) ?? {});
    (req as any).user = rows.get(sid)?.passport?.user;
    if (req.path.startsWith("/api/mask-mode")) controls.maskModeRequests++;
    next();
  });

  app.get("/api/auth/user", (req, res) => {
    const userId = (req.user as any)?.dbUser?.id as string | undefined;
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    return res.json({
      user: { id: userId, email: null, firstName: "Fixture", lastName: "User", isActive: true },
      permissions: controls.enabled
        ? (permissionsByUser.get(userId) ?? [])
        : (permissionsByUser.get(userId) ?? []).filter(p => p !== MASK_MODE_PERMISSION),
      components: [...extraComponents, ...(controls.enabled ? [MASK_MODE_COMPONENT_ID] : [])],
      masquerade: { isMasquerading: false },
      timezone: { systemTimeZone: "UTC", userTimeZone: null, allowUserTimezones: false },
    });
  });

  app.all("/api/domain", (_req, res) => { controls.effects++; res.json(RAW); });
  app.get("/files/canary.pdf", (_req, res) => res.type("application/pdf").send(CANARY));
  app.get("/", (_req, res) => res.send("<html><title>Normal application</title><body>Normal application</body></html>"));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ws = new WebSocketServer({ server, path: "/ws" });
  ws.on("connection", (socket) => {
    socket.send(JSON.stringify(RAW));
  });
  return {
    origin, rows, controls, app,
    request(path: string, init: RequestInit = {}, sid = "presenter") {
      return fetch(`${origin}${path}`, {
        ...init,
        redirect: "manual",
        headers: { cookie: `fixture=${sid}`, origin, "Content-Type": "application/json", ...init.headers },
      });
    },
    async close() {
      ws.clients.forEach(socket => socket.terminate());
      await new Promise<void>(resolve => ws.close(() => resolve()));
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    },
  };
}
