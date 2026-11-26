import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { createDevelopmentAssetHandler } from "../../server/development-assets";

describe("public development assets before session handling", () => {
  it.each([
    "/src/main.tsx",
    "/@vite/client",
    "/@react-refresh",
    "/@id/__x00__virtual:components",
    "/@fs/home/runner/workspace/components/edls/client/src/routes.tsx",
    "/node_modules/.vite/deps/react.js",
  ])("serves %s without continuing into session middleware", (path) => {
    const assets = createDevelopmentAssetHandler();
    const serve = vi.fn();
    const next = vi.fn();
    assets.attach(serve);
    assets.middleware({ method: "GET", path } as Request, {} as Response, next);
    expect(serve).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ["GET", "/api/users"],
    ["GET", "/api/report.js"],
    ["GET", "/api/ws/example"],
    ["GET", "/workers"],
    ["GET", "/"],
    ["GET", "/src-private"],
    ["GET", "/@react-refresh-private"],
    ["POST", "/src/main.tsx"],
    ["DELETE", "/@fs/example"],
  ])("keeps %s %s on the normal authentication path", (method, path) => {
    const assets = createDevelopmentAssetHandler();
    const serve = vi.fn();
    const next = vi.fn();
    assets.attach(serve);
    assets.middleware({ method, path } as Request, {} as Response, next);
    expect(serve).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });

  it("supports HEAD and lets Vite misses continue through normal authentication", () => {
    const assets = createDevelopmentAssetHandler();
    const next = vi.fn();
    const req = { method: "HEAD", path: "/src/missing.tsx" } as Request;
    assets.middleware(req, {} as Response, next);
    expect(next).toHaveBeenCalledOnce();
    next.mockClear();
    assets.attach((_req, _res, done) => done());
    assets.middleware(req, {} as Response, next);
    expect(next).toHaveBeenCalledOnce();
  });
});
