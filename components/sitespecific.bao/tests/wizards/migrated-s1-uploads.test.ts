import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";

/**
 * Migrated S1 employer uploads are ordinary wizards: every wizard route is
 * open to them, but they can't be deleted, S1-sourced files (`metadata.s1`)
 * can't be renamed or deleted, and provenance can't be written by the app.
 */
const state = vi.hoisted(() => ({
  wizards: new Map<string, any>(),
  files: new Map<string, any>(),
  pluginGet: vi.fn(),
  check: vi.fn(),
}));

vi.mock("../../../../server/storage", () => ({
  storage: {
    wizards: {
      getById: vi.fn(async (id: string) => state.wizards.get(id)),
      update: vi.fn(async (id: string, patch: any) => Object.assign(state.wizards.get(id), patch)),
    },
    advisoryLock: { withTransactionLock: vi.fn(async (_key: string, work: () => Promise<unknown>) => work()) },
    entityFiles: {
      get: vi.fn(async (_context: string, wizardId: string, attachmentId: string) => {
        const file = state.files.get(attachmentId.replace(/^att-/, ""));
        return file && file.entityId === wizardId ? { id: attachmentId, file } : undefined;
      }),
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
import { enforceWizardRecordAccess } from "../../../../server/plugins/wizards/entity-access";
import { deleteWizardWithAttachments } from "../../../../server/plugins/wizards/attachments";
import { S1_ATTACHMENT_REFUSAL } from "../../server/storage/wizard-policy";
import { createWizardStorage } from "../../../../server/storage/wizards";
import { S1_MIGRATED_DELETE_REFUSAL, S1_PROVENANCE_WRITE_REFUSAL } from "../../shared/s1-imported-upload";

const MIGRATED = "s1-employer-upload-3000";
const NATIVE = "native-wizard";
const s1Import = { kind: "s1-employer-upload", version: 2, feedNid: 3000, parentNid: 2999, employerNid: 10,
  sourceType: "sirius_smf_feed_ehrs", sourceStatus: "complete", createdEpoch: 1, changedEpoch: 2,
  postComplete: true, reviewComplete: false };
let server: http.Server;
let baseUrl: string;

beforeEach(async () => {
  state.wizards.clear(); state.files.clear();
  state.wizards.set(MIGRATED, { id: MIGRATED, type: "bao_monthly_hours", status: "completed", entityId: "employer-a",
    data: { launchArguments: { year: 2024, month: 3 }, uploadedFileId: "s1-file", s1Import } });
  state.wizards.set(NATIVE, { id: NATIVE, type: "bao_monthly_hours", status: "draft", entityId: "employer-a", data: {} });
  for (const [id, entityId, metadata] of [["s1-file", MIGRATED, { s1: { fid: 77 } }],
    ["replacement-file", MIGRATED, { purpose: "feed-upload" }], ["native-file", NATIVE, null]] as const) {
    state.files.set(id, { id, entityType: "entity-files:wizard", entityId, fileName: "upload.csv", metadata,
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

describe("migrated upload as an ordinary wizard", () => {
  const request = (method: string, path: string) => ({ method, path } as any);
  it("opens every wizard route on a migrated upload", async () => {
    for (const [method, path] of [["GET", `/api/wizards/${MIGRATED}`], ["GET", `/api/wizards/${MIGRATED}/files`],
      ["PATCH", `/api/wizards/${MIGRATED}`], ["POST", `/api/wizards/${MIGRATED}/dispatch/map/submit`],
      ["POST", `/api/wizards/${MIGRATED}/dispatch/preview/run`]]) {
      expect(await enforceWizardRecordAccess(MIGRATED, request(method, path))).toEqual({ ok: true });
    }
  });
  it("refuses deleting a migrated upload and leaves it in place", async () => {
    expect(await deleteWizardWithAttachments(MIGRATED))
      .toEqual({ deleted: false, failedFileIds: [], blockedReason: S1_MIGRATED_DELETE_REFUSAL });
    expect(state.wizards.get(MIGRATED).status).toBe("completed");
    expect(S1_MIGRATED_DELETE_REFUSAL).toBe("Migrated S1 uploads can't be deleted.");
  });
  it("refuses provenance written through create and step patches", async () => {
    const wizards = createWizardStorage();
    await expect(wizards.create({ type: "bao_monthly_hours", status: "draft", data: { s1Import } } as any))
      .rejects.toThrow(S1_PROVENANCE_WRITE_REFUSAL);
    await expect(wizards.createMonthlyWizard({ wizard: { type: "bao_monthly_hours", status: "draft",
      data: { historicalEmployerUpload: s1Import } } as any, employerId: "employer-a", year: 2024, month: 3 }))
      .rejects.toThrow(S1_PROVENANCE_WRITE_REFUSAL);
    await expect(wizards.mergeData(MIGRATED, { s1Import: null })).rejects.toThrow(S1_PROVENANCE_WRITE_REFUSAL);
    await expect(wizards.writeStepProgress(MIGRATED, "map", "run", {}, false, { s1Import }))
      .rejects.toThrow(S1_PROVENANCE_WRITE_REFUSAL);
  });
});

describe("S1-sourced attachment routes", () => {
  it("lets staff download an S1-sourced attachment", async () => {
    const response = await fetch(`${baseUrl}/api/files/s1-file/download`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("synthetic");
  });
  it("refuses renaming or deleting an S1-sourced file through either route", async () => {
    for (const method of ["PATCH", "DELETE"]) {
      for (const [path, body] of [[`/api/entity-files/wizard/${MIGRATED}/att-s1-file`, undefined],
        ["/api/files/s1-file", { metadata: { renamed: true } }]] as const) {
        const response = await send(method, path, body);
        expect(response.status).toBe(409);
        expect((await response.json()).message).toBe(S1_ATTACHMENT_REFUSAL);
      }
    }
  });
  it("keeps app-uploaded files on a migrated upload, and native files, editable", async () => {
    for (const [wizardId, fileId] of [[MIGRATED, "replacement-file"], [NATIVE, "native-file"]]) {
      expect((await send("PATCH", `/api/entity-files/wizard/${wizardId}/att-${fileId}`)).status).toBe(200);
      expect((await send("DELETE", `/api/entity-files/wizard/${wizardId}/att-${fileId}`)).status).toBe(200);
      expect((await send("PATCH", `/api/files/${fileId}`, { metadata: { renamed: true } })).status).toBe(200);
      expect((await send("DELETE", `/api/files/${fileId}`)).status).toBe(200);
    }
  });
});
