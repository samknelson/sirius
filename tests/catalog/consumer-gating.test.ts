import type { AddressInfo } from "node:net";
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const isComponentEnabledSpy = vi.fn(async (componentId: string) => componentId === "enabled-comp");

vi.mock("../../server/modules/components", () => ({
  isComponentEnabled: (componentId: string) => isComponentEnabledSpy(componentId),
}));

vi.mock("../../server/services/access-policy-evaluator", () => ({
  requireAccess: () => (_req: any, _res: any, next: any) => next(),
  buildContext: async () => ({ user: { id: "admin-1" } }),
}));

vi.mock("../../server/storage", () => ({
  storage: {
    users: {
      userHasPermission: async () => true,
    },
  },
}));

vi.mock("../../server/services/files", () => ({
  listFileSystemConfigs: () => [{ id: "local", access: "private" }],
  FileSystemNotConfiguredError: class extends Error {},
}));

vi.mock("../../server/services/entity-files/config", () => ({
  getEntityFilesContextConfig: async () => null,
  resolveUsableContextConfig: async () => ({ config: null, reason: "unconfigured" }),
  ENTITY_FILES_DIRECTORY_TOKEN: ":entity-id",
}));

vi.mock("../../server/services/entity-files/registry", () => ({
  getEntityFileContext: () => ({ tokens: [], publishedAsset: false }),
  listEntityFileContexts: () => [
    { id: "worker", label: "Workers", recordLabel: "Worker" },
    { id: "enabled-area", label: "Enabled Area", recordLabel: "Enabled", component: "enabled-comp" },
    { id: "disabled-area", label: "Disabled Area", recordLabel: "Disabled", component: "disabled-comp" },
  ],
}));

vi.mock("../../server/services/entity-notes/config", () => ({
  getEntityNotesContextConfig: async () => undefined,
}));

vi.mock("../../server/services/entity-notes/registry", () => ({
  getEntityNoteContext: () => undefined,
  listEntityNoteContexts: () => [
    { id: "worker", label: "Workers", recordLabel: "Worker" },
    { id: "enabled-area", label: "Enabled Area", recordLabel: "Enabled", component: "enabled-comp" },
    { id: "disabled-area", label: "Disabled Area", recordLabel: "Disabled", component: "disabled-comp" },
  ],
}));

vi.mock("../../server/storage/entity-metadata-record-tables", () => ({
  listMetadataRecordContexts: () => [
    { contextId: "workers", label: "Workers", hrefTemplate: "/workers/{id}" },
    { contextId: "grievances", label: "Grievances", hrefTemplate: "/grievances/{id}", component: "grievance" },
  ],
}));

const {
  clearCatalogComponentSource,
  readCatalog,
  resetCatalogRegistry,
  setCatalogComponentSource,
} = await import("@shared/catalog");
const { registerEntityFileAreasCatalog } = await import("../../server/services/entity-files/catalog");
const { registerEntityNoteAreasCatalog } = await import("../../server/services/entity-notes/catalog");
const {
  RECORD_HISTORY_AREAS_CATALOG,
  registerRecordHistoryAreasCatalog,
} = await import("../../server/storage/entity-metadata-record-catalog");
const { registerEntityFileRoutes } = await import("../../server/modules/entity-files");
const { registerEntityNotesRoutes } = await import("../../server/modules/entity-notes");

let baseUrl = "";
let server: http.Server;

async function getJson(path: string): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`);
  return { status: response.status, body: await response.json() };
}

beforeAll(async () => {
  const app = express();
  const requireAuth = (_req: any, _res: any, next: any) => next();
  registerEntityFileRoutes(app, requireAuth);
  registerEntityNotesRoutes(app, requireAuth);
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  clearCatalogComponentSource();
});

beforeEach(() => {
  isComponentEnabledSpy.mockClear();
  resetCatalogRegistry();
  clearCatalogComponentSource();
  setCatalogComponentSource({
    isEnabled: (id) => id === "enabled-comp" || id === "grievance",
    getRevision: () => 1,
  });
  registerEntityFileAreasCatalog();
  registerEntityNoteAreasCatalog();
  registerRecordHistoryAreasCatalog();
});

describe("catalog consumer gating for core vs optional components", () => {
  it("GET /api/entity-files/contexts treats core as non-gated and skips isComponentEnabled('core')", async () => {
    const { status, body } = await getJson("/api/entity-files/contexts");

    expect(status).toBe(200);
    expect(body.contexts).toEqual([
      expect.objectContaining({ id: "worker", component: null, componentEnabled: true }),
      expect.objectContaining({ id: "enabled-area", component: "enabled-comp", componentEnabled: true }),
      expect.objectContaining({ id: "disabled-area", component: "disabled-comp", componentEnabled: false }),
    ]);
    expect(isComponentEnabledSpy).not.toHaveBeenCalledWith("core");
    expect(isComponentEnabledSpy).toHaveBeenCalledWith("enabled-comp");
    expect(isComponentEnabledSpy).toHaveBeenCalledWith("disabled-comp");
  });

  it("GET /api/entity-notes/contexts treats core as non-gated and skips isComponentEnabled('core')", async () => {
    const { status, body } = await getJson("/api/entity-notes/contexts");

    expect(status).toBe(200);
    expect(body.contexts).toEqual([
      expect.objectContaining({ id: "worker", component: null, componentEnabled: true }),
      expect.objectContaining({ id: "enabled-area", component: "enabled-comp", componentEnabled: true }),
      expect.objectContaining({ id: "disabled-area", component: "disabled-comp", componentEnabled: false }),
    ]);
    expect(isComponentEnabledSpy).not.toHaveBeenCalledWith("core");
    expect(isComponentEnabledSpy).toHaveBeenCalledWith("enabled-comp");
    expect(isComponentEnabledSpy).toHaveBeenCalledWith("disabled-comp");
  });

  it("record-history-areas forwards component provenance and defaults core tables to 'core'", () => {
    const result = readCatalog(RECORD_HISTORY_AREAS_CATALOG, {
      authenticated: true,
      hasPermission: (p) => p === "admin",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.catalog.entries).toEqual([
      { id: "workers", name: "Workers", component: "core", detail: { hrefTemplate: "/workers/{id}" } },
      { id: "grievances", name: "Grievances", component: "grievance", detail: { hrefTemplate: "/grievances/{id}" } },
    ]);
  });
});
