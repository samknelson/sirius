import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, vi } from "vitest";
import { alterHooks } from "@shared/alter";
import { registerHelpRoutes } from "../../../server/modules/helps";
import { likePatternMatches } from "../../../server/help/path-match";

/** Real read handlers with isolated synthetic authentication and local-help storage. */
export function createHelpRouteFixture(options: { register?: () => void; enabled?: (id: string) => boolean } = {}) {
  const localHelp = Object.freeze({
    id: "fictional-local-help", paths: ["/workers/%/benefits/scan"],
    summary: "Organization-specific review", details: "<p>Retained local procedure.</p>", data: null,
  });
  const before = JSON.stringify(localHelp);
  const local = {
    getAll: vi.fn(async () => [localHelp]),
    findMatchingForPath: vi.fn(async (path: string) =>
      localHelp.paths.some(pattern => likePatternMatches(pattern, path)) ? [localHelp] : []),
    create: vi.fn(), update: vi.fn(), delete: vi.fn(),
  };
  let server: http.Server;
  let base: string;
  beforeAll(async () => {
    if (!alterHooks.isClosed()) {
      options.register?.();
      const enabled = options.enabled ?? (() => false);
      alterHooks.close({ isKnown: () => true, isEnabled: enabled, isEnabledSync: enabled });
    }
    const app = express();
    registerHelpRoutes(app,
      (req, res, next) => req.headers["x-test-user"] ? next() : void res.sendStatus(401),
      () => (_req, res) => { res.sendStatus(403); },
      { helps: local } as any,
      { resolveEffectiveAudience: async () => "admin" },
    );
    server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve, reject) =>
    server.close(error => error ? reject(error) : resolve())));
  const url = (path: string) => `${base}${path}`;
  const read = (path: string) => fetch(url(path), { headers: { "x-test-user": "fixture-user" } });
  return { localHelp, before, local, url, read };
}
