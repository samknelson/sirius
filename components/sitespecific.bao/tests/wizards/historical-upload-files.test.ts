import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";

/**
 * Migrated S1 employer upload files hang off historical wizards read-only:
 * listing and download work, every change through either file route is a
 * 409, uploads stay refused, and native wizards behave exactly as before.
 */
const state = vi.hoisted(() => ({
  wizards: new Map<string, any>(),
  files: new Map<string, any>(),
  pluginGet: vi.fn(),
  check: vi.fn(),
}));

vi.mock("../../../../server/storage", () => ({
  storage: {
    wizards: { getById: vi.fn(async (id: string) => state.wizards.get(id)) },
    entityFiles: {
      list: vi.fn(async (_context: string, wizardId: string) => [...state.files.values()]
        .filter(f => f.entityId === wizardId).map(file => ({ id: `att-${file.id}`, file }))),
      update: vi.fn(async (_c: string, _e: string, id: string, data: any) => ({ id, ...data })),
      deleteWithFile: vi.fn(async () => true),
      createWithFile: vi.fn(),
    },
    files: {
      list: vi.fn(async () => []),
      getById: vi.fn(async (id: string) => state.files.get(id)),
      update: vi.fn(async (id: string) => state.files.get(id)),
      delete: vi.fn(async () => true),
    },
  },
}));
vi.mock("../../../../server/services/files", () => ({
  fileSystemService: {
    download: vi.fn(async () => Buffer.from("synthetic")),
    remove: vi.fn(async () => undefined),
    upload: vi.fn(),
  },
  isFileSystemConfigured: vi.fn(() => true),
  getFileSystemConfig: vi.fn(() => ({ access: "private" })),
  getFileSystemProvider: vi.fn(),
  listFileSystemConfigs: vi.fn(() => []),
  FileSystemNotConfiguredError: class extends Error {},
  FilePathTraversalError: class extends Error {},
}));
vi.mock("../../../../server/services/files/providers/local", () => ({ LocalFileSystemProvider: class {} }));
vi.mock("../../../../server/services/access-policy-evaluator", () => ({
  requireAccess: vi.fn(() => (_req: unknown, _res: unknown, next: () => void) => next()),
  checkAccess: vi.fn(async () => ({ granted: true })),
  checkAccessInline: vi.fn(async (_req: unknown, policy: string) => ({ granted: await state.check(policy) })),
  buildContext: vi.fn(async (req: any) => ({ user: req.user?.dbUser })),
}));
vi.mock("../../../../server/services/entity-files/registry", () => ({
  getEntityFileContext: vi.fn((id: string) => id === "wizard" ? {
    id: "wizard", label: "Wizards", recordLabel: "Wizard",
    checkAccess: async () => true,
    entityExists: async (entityId: string) => state.wizards.has(entityId),
  } : undefined),
  listEntityFileContexts: vi.fn(() => []),
}));
vi.mock("../../../../server/services/entity-files/config", () => ({
  resolveUsableContextConfig: vi.fn(async () => ({ config: { file_system: "private", directory: "" } })),
  getEntityFilesContextConfig: vi.fn(),
  expandDirectoryTemplate: vi.fn(() => ""),
  isExtensionAllowed: vi.fn(() => true),
  ENTITY_FILES_DIRECTORY_TOKEN: ":entity-id",
}));
vi.mock("../../../../server/plugins/wizards/registry", async () => {
  const { baoMonthlyMutationPolicy } = await import("../../server/storage/wizard-policy");
  return { wizardPluginRegistry: {
    get: state.pluginGet,
    list: () => [{ id: "bao_monthly_hours", mutationPolicy: baoMonthlyMutationPolicy }],
  } };
});
vi.mock("../../../../server/services/component/cache", () => ({ isComponentEnabledSync: () => true }));
vi.mock("../../../../server/modules/components", () => ({ isComponentEnabled: vi.fn(async () => true) }));
vi.mock("../../../../server/services/catalog-viewer", () => ({ catalogViewerForCatalog: vi.fn() }));
vi.mock("../../../../server/utils/content-disposition", () => ({ buildContentDisposition: vi.fn(() => "attachment") }));
vi.mock("../../../../server/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() },
  storageLogger: { info: vi.fn() },
}));

import { registerFileRoutes } from "../../../../server/modules/files";
import { registerEntityFileRoutes } from "../../../../server/modules/entity-files";
import { checkWizardRecordAccess, enforceWizardRecordAccess } from "../../../../server/plugins/wizards/entity-access";
import { HISTORICAL_UPLOAD_REFUSAL } from "../../shared/historical-employer-upload";

const HISTORICAL = "s1-employer-upload-3000";
const NATIVE = "native-wizard";
let server: http.Server;
let baseUrl: string;

beforeEach(async () => {
  state.wizards.clear(); state.files.clear();
  state.wizards.set(HISTORICAL, { id: HISTORICAL, type: "bao_monthly_hours", status: "completed", entityId: "employer-a",
    data: { historicalEmployerUpload: { kind: "s1-employer-upload", version: 1, feedNid: 3000,
      sourceType: "sirius_smf_feed_ehrs_correction", fileAvailable: false } } });
  state.wizards.set(NATIVE, { id: NATIVE, type: "bao_monthly_hours", status: "draft", entityId: "employer-a", data: {} });
  for (const [id, entityId] of [["historical-file", HISTORICAL], ["native-file", NATIVE]]) {
    state.files.set(id, { id, entityType: "entity-files:wizard", entityId, fileName: "upload.csv",
      mimeType: "text/csv", size: 9, fileSystemId: "private", storagePath: `${id}.csv` });
  }
  state.pluginGet.mockReturnValue({ id: "bao_monthly_hours", entityType: "employer", steps: [] });
  state.check.mockImplementation(async (policy: string) => policy === "staff" || policy === "employer.mine");
  const app = express();
  app.use(express.json());
  const requireAuth = (req: any, _res: any, next: () => void) => {
    req.user = { claims: { sub: "staff" }, dbUser: { id: "staff", isActive: true } }; next();
  };
  registerFileRoutes(app, requireAuth, () => (_req: any, _res: any, next: () => void) => next());
  registerEntityFileRoutes(app, requireAuth);
  server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

const send = (method: string, path: string, body: unknown = { name: "renamed" }) =>
  fetch(`${baseUrl}${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("historical wizard file access", () => {
  const request = (method: string, path: string) => ({ method, path } as any);
  it("serves the record and its file list, and refuses everything else", async () => {
    expect(await enforceWizardRecordAccess(HISTORICAL, request("GET", `/api/wizards/${HISTORICAL}/files`))).toEqual({ ok: true });
    expect(await enforceWizardRecordAccess(HISTORICAL, request("GET", `/api/wizards/${HISTORICAL}`))).toEqual({ ok: true });
    for (const [method, path] of [["POST", `/api/wizards/${HISTORICAL}/files`], ["PATCH", `/api/wizards/${HISTORICAL}`],
      ["DELETE", `/api/wizards/${HISTORICAL}`], ["GET", `/api/wizards/${HISTORICAL}/steps`]]) {
      expect(await enforceWizardRecordAccess(HISTORICAL, request(method, path)))
        .toEqual({ ok: false, status: 409, message: HISTORICAL_UPLOAD_REFUSAL });
    }
  });
  it("does not refuse history in the ownership check that file.read uses for downloads", async () => {
    expect(await checkWizardRecordAccess(HISTORICAL, state.check, async () => true)).toEqual({ ok: true });
  });
  it("leaves native wizards unrestricted", async () => {
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
      expect(await enforceWizardRecordAccess(NATIVE, request(method, `/api/wizards/${NATIVE}/files`))).toEqual({ ok: true });
    }
  });
  it("uses the split refusal text", () => {
    expect(HISTORICAL_UPLOAD_REFUSAL).toBe("This is historical S1 upload history. Resume, processing, rerun and editing are not supported.");
  });
});

describe("historical wizard file routes", () => {
  it("lets staff download a historical attachment", async () => {
    const response = await fetch(`${baseUrl}/api/files/historical-file/download`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("synthetic");
  });
  it("refuses changes through the entity-files route with 409", async () => {
    for (const method of ["PATCH", "DELETE"]) {
      const response = await send(method, `/api/entity-files/wizard/${HISTORICAL}/att-historical-file`);
      expect(response.status).toBe(409);
      expect((await response.json()).message).toBe(HISTORICAL_UPLOAD_REFUSAL);
    }
  });
  it("refuses changes through the generic files route with 409", async () => {
    for (const method of ["PATCH", "DELETE"]) {
      const response = await send(method, "/api/files/historical-file", { metadata: { renamed: true } });
      expect(response.status).toBe(409);
      expect((await response.json()).message).toBe(HISTORICAL_UPLOAD_REFUSAL);
    }
  });
  it("still refuses uploads to a historical wizard", async () => {
    const form = new FormData();
    form.append("file", new Blob(["synthetic"], { type: "text/csv" }), "upload.csv");
    const response = await fetch(`${baseUrl}/api/entity-files/wizard/${HISTORICAL}`, { method: "POST", body: form });
    expect(response.status).toBe(409);
    expect((await response.json()).message).toBe(HISTORICAL_UPLOAD_REFUSAL);
  });
  it("keeps native wizard attachments editable and deletable through both routes", async () => {
    expect((await send("PATCH", `/api/entity-files/wizard/${NATIVE}/att-native-file`)).status).toBe(200);
    expect((await send("DELETE", `/api/entity-files/wizard/${NATIVE}/att-native-file`)).status).toBe(200);
    expect((await send("PATCH", "/api/files/native-file", { metadata: { renamed: true } })).status).toBe(200);
    expect((await send("DELETE", "/api/files/native-file")).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/files/native-file/download`)).status).toBe(200);
  });
});
