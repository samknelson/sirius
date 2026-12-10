import { beforeEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { deflateSync } from "node:zlib";
import { contentHash, fileResponsePolicy, inspectContent, isTrusted, FILE_RESPONSE_CSP } from "../../server/services/files/serving-policy";

const state = vi.hoisted(() => ({
  row: undefined as any,
  bytes: Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>"),
  updates: [] as any[],
  writes: [] as any[],
  access: true,
  admin: true,
  immutable: false,
  signed: vi.fn(),
}));
vi.mock("../../server/storage/transaction-context", async () => (await import("../storage/fixtures/storage-mocks")).createTransactionContextMock({
  getClient: () => ({
    insert: () => ({
      values: (value: any) => {
        state.writes.push(value);
        return { returning: async () => [{ id: "file", ...value }] };
      },
    }),
    select: () => ({ from: () => ({ where: async () => state.row ? [state.row] : [] }) }),
    update: () => ({
      set: (value: any) => {
        state.updates.push(value);
        return { where: () => ({ returning: async () => state.row ? [{ ...state.row, ...value }] : [] }) };
      },
    }),
  }),
}));
vi.mock("../../server/services/entity-files/template-assets", () => ({
  isTemplateAsset: () => state.immutable,
  refuseTemplateAssetMutation: () => { throw new Error("immutable"); },
  AttachmentError: class extends Error { constructor(readonly status: number, message: string) { super(message); } },
}));
vi.mock("../../server/services/entity-files/registry", () => ({ getEntityFileContext: () => undefined }));
vi.mock("../../server/services/files", () => ({
  fileSystemService: {
    download: async () => state.bytes,
    getSignedUrl: state.signed,
  },
  getFileSystemConfig: () => ({ access: state.access ? "public" : "private" }),
  isFileSystemConfigured: () => true,
  FileSystemNotConfiguredError: class extends Error {},
  FilePathTraversalError: class extends Error {},
}));
vi.mock("../../server/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("../../server/services/access-policy-evaluator", () => ({
  requireAccess: (policy: string) => (_req: any, res: any, next: () => void) => {
    if ((policy === "admin" && !state.admin) || (policy === "file.read" && !state.access)) {
      return res.status(403).json({ message: "denied" });
    }
    next();
  },
  buildContext: vi.fn(),
  checkAccess: vi.fn(),
}));
vi.mock("../../server/storage", async () => {
  const { createFileStorage } = await import("../../server/storage/files");
  return { storage: { files: createFileStorage() } };
});

import { createFileStorage, fileLoggingConfig } from "../../server/storage/files";
import { files, insertFileSchema } from "@shared/schema";
import { registerFileRoutes } from "../../server/modules/files";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=", "base64");
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xd9]);

beforeEach(() => {
  state.row = { id: "file", fileName: "claimed.png", fileSystemId: "assets", storagePath: "same-key", mimeType: "image/png", size: 1, status: "live", trusted: false, trustedContentHash: null };
  state.bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  state.updates = [];
  state.writes = [];
  state.admin = state.access = true;
  state.immutable = false;
  state.signed.mockReset();
});

describe("the central file trust contract", () => {
  it("automatically recognizes only verified PNG/JPEG/PDF, including pooled JPEG buffers", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText("Fictional preview");
    for (const [bytes, mime] of [[png, "image/png"], [jpeg, "image/jpeg"], [Buffer.from(await pdf.save()), "application/pdf"]] as const) {
      const policy = await fileResponsePolicy({ trusted: false }, bytes, "unrelated.html");
      expect(policy.trusted).toBe(true);
      expect(policy.headers["Content-Type"]).toBe(mime);
      expect(policy.headers["Content-Disposition"]).toMatch(/^inline;/);
    }
    for (const bytes of [Buffer.from("%PDF-1.7\nfake %%EOF"), png.subarray(0, 24), Buffer.from("GIF89a")]) {
      expect((await inspectContent(bytes)).automaticallyEligible).toBe(false);
    }
  });

  it("keeps legacy/default active uploads binary attachments, regardless of claimed metadata", async () => {
    for (const bytes of [state.bytes, Buffer.from("<!doctype html><script>alert(1)</script>"), Buffer.from('<?xml version="1.0"?><root/>')]) {
      const policy = await fileResponsePolicy({}, bytes, "spoofed.png");
      expect(policy.trusted).toBe(false);
      expect(policy.headers["Content-Type"]).toBe("application/octet-stream");
      expect(policy.headers["Content-Disposition"]).toMatch(/^attachment;/);
      expect(policy.headers["Content-Length"]).toBe(String(bytes.length));
    }
  });

  it("binds approval to bytes, retains sandboxing after approval, and supports explicit downloads", async () => {
    const content = await inspectContent(state.bytes);
    const approval = { trusted: true, trustedContentHash: content.hash };
    expect(isTrusted(approval, content)).toBe(true);
    expect(isTrusted({ trusted: false }, content)).toBe(false);
    expect(isTrusted(approval, await inspectContent(Buffer.concat([state.bytes, Buffer.from("changed")])))).toBe(false);
    const inline = await fileResponsePolicy(approval, state.bytes, 'a"\r\nbad.svg');
    expect(inline.headers["Content-Type"]).toBe("image/svg+xml");
    expect(inline.headers["Content-Disposition"]).toMatch(/^inline;/);
    expect(inline.headers["Content-Disposition"]).not.toMatch(/[\r\n]/);
    expect(inline.headers["Content-Security-Policy"]).toBe(FILE_RESPONSE_CSP);
    expect(FILE_RESPONSE_CSP).not.toMatch(/allow-scripts|allow-same-origin/);
    expect(inline.headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(inline.headers["Cache-Control"]).toBe("no-store");
    const download = await fileResponsePolicy(approval, state.bytes, "active.svg", true);
    expect(download.headers["Content-Disposition"]).toMatch(/^attachment;/);
    const unknown = Buffer.from("unsupported binary");
    const fallback = await fileResponsePolicy({ trusted: true, trustedContentHash: contentHash(unknown) }, unknown, "anything.bin");
    expect(fallback.trusted).toBe(true);
    expect(fallback.headers["Content-Disposition"]).toMatch(/^attachment;/);
    expect(fallback.headers["Content-Type"]).toBe("application/octet-stream");
  });

  it("refuses unterminated PNG metadata and excessive expansion without blocking the application", async () => {
    const chunk = (type: string, data: Buffer) => {
      const header = Buffer.alloc(8);
      header.writeUInt32BE(data.length);
      header.write(type, 4, "ascii");
      return Buffer.concat([header, data, Buffer.alloc(4)]);
    };
    const ihdr = png.subarray(0, 33);
    const malformed = Buffer.concat([ihdr, chunk("tEXt", Buffer.from("unterminated-keyword"))]);
    const bomb = Buffer.concat([
      ihdr, chunk("IDAT", deflateSync(Buffer.alloc(1024 * 1024))), chunk("IEND", Buffer.alloc(0)),
    ]);
    // The production verifier is an isolated worker with an enforceable
    // deadline. Never invoke the formerly hanging decoder on this test thread.
    for (const bytes of [malformed, bomb]) {
      let responsive = false;
      const pending = fileResponsePolicy({}, bytes, "bad.png");
      await new Promise<void>((resolve) => setImmediate(() => { responsive = true; resolve(); }));
      const policy = await pending;
      expect(responsive).toBe(true);
      expect(policy.headers["Content-Type"]).toBe("application/octet-stream");
      expect(policy.headers["Content-Disposition"]).toMatch(/^attachment;/);
      expect(policy.headers["Content-Security-Policy"]).toBe(FILE_RESPONSE_CSP);
      // A refused/hung worker must release its slot and leave valid files usable.
      expect((await fileResponsePolicy({}, png, "good.png")).trusted).toBe(true);
    }
  }, 10000);
});

describe("approval storage boundaries", () => {
  it("excludes security fields from inserts and strips attempts to self-approve at runtime", async () => {
    expect(files.trusted.notNull).toBe(true);
    expect(files.trusted.default).toBe(false);
    const input = { ...state.row, uploadedBy: "fictional", trusted: true, trustedContentHash: "forged" };
    const parsed = insertFileSchema.parse(input);
    expect(parsed).not.toHaveProperty("trusted");
    expect(parsed).not.toHaveProperty("trustedContentHash");
    const store = createFileStorage();
    await store.create(input);
    expect(state.writes[0]).toMatchObject({ trusted: false, trustedContentHash: null });
    await store.update("file", { metadata: {}, trusted: true, trustedContentHash: "forged" } as any);
    expect(state.updates.at(-1)).toEqual({ metadata: {} });
  });

  it("clears approval when content is retargeted but retains it for harmless edits", async () => {
    const store = createFileStorage();
    for (const update of [{ storagePath: "other" }, { fileSystemId: "other" }, { size: 3 }]) {
      await store.update("file", update);
      expect(state.updates.at(-1)).toMatchObject({ trusted: false, trustedContentHash: null });
    }
    await store.update("file", { fileName: "rename.svg", metadata: { note: "unchanged bytes" } });
    expect(state.updates.at(-1)).not.toHaveProperty("trusted");
    await store.invalidateInlineApproval("assets", "same-key");
    expect(state.updates.at(-1)).toEqual({ trusted: false, trustedContentHash: null });
    expect(fileLoggingConfig.methods).toHaveProperty("updateInlineApproval");
  });
});

// Capture registered handlers without starting a server or using real auth/data.
function route(method: string, path: string | RegExp) {
  const routes: { method: string; path: string | RegExp; handlers: any[] }[] = [];
  const app: any = {};
  for (const verb of ["get", "put", "post", "patch", "delete"]) {
    app[verb] = (p: string | RegExp, ...handlers: any[]) => routes.push({ method: verb, path: p, handlers });
  }
  registerFileRoutes(app, (_req, _res, next) => next(), () => (_req, _res, next) => next());
  const found = routes.find((r) => r.method === method && (typeof path === "string" ? r.path === path : r.path instanceof RegExp));
  if (!found) throw new Error("Missing route");
  return async (body?: unknown, query: any = {}) => {
    const res: any = {
      code: 200, headers: {}, body: undefined,
      status(code: number) { this.code = code; return this; },
      json(value: any) { this.body = value; return this; },
      send(value: any) { this.body = value; return this; },
      set(value: any) { Object.assign(this.headers, value); return this; },
      setHeader(key: string, value: any) { this.headers[key] = value; },
    };
    const req: any = { params: { id: "file", 0: "assets", 1: "same-key" }, body, query };
    const run = async (i: number): Promise<void> => {
      let more: Promise<void> | undefined;
      if (found.handlers[i]) await found.handlers[i](req, res, () => { more = run(i + 1); });
      await more;
    };
    await run(0);
    return res;
  };
}

describe("core file delivery and approval routes", () => {
  it("requires file access AND admin authority, records approval separately and supports revocation", async () => {
    const approve = route("put", "/api/files/:id/inline-approval");
    state.admin = false;
    expect((await approve({ trusted: true })).code).toBe(403);
    state.admin = true;
    state.access = false;
    expect((await approve({ trusted: true })).code).toBe(403);
    expect(state.updates).toHaveLength(0);
    state.access = true;
    expect((await approve({ trusted: true, metadata: {} })).code).toBe(400);
    const result = await approve({ trusted: true });
    expect(result.body.isTrusted).toBe(true);
    expect(state.updates.at(-1)).toEqual({ trusted: true, trustedContentHash: contentHash(state.bytes) });
    await approve({ trusted: false });
    expect(state.updates.at(-1)).toEqual({ trusted: false, trustedContentHash: null });
    state.immutable = true;
    expect((await approve({ trusted: true })).code).toBe(409);
    state.immutable = false;
    state.row.status = "missing";
    expect((await approve({ trusted: true })).code).toBe(404);
  });

  it("uses the same byte policy for public and authenticated delivery, never redirects or signs", async () => {
    const authenticated = route("get", "/api/files/:id/download");
    const publicFile = route("get", /public-files/);
    for (const serve of [authenticated, publicFile]) {
      const result = await serve();
      expect(result.headers["Content-Type"]).toBe("application/octet-stream");
      expect(result.headers["Content-Disposition"]).toMatch(/^attachment;/);
      expect(result.body).toEqual(state.bytes);
      state.row.trusted = true;
      state.row.trustedContentHash = contentHash(state.bytes);
      expect((await serve()).headers["Content-Type"]).toBe("image/svg+xml");
      expect((await serve(undefined, { download: "1" })).headers["Content-Disposition"]).toMatch(/^attachment;/);
      state.row.trusted = false;
    }
    expect((await route("get", "/api/files/:id/url")()).body).toEqual({ url: "/api/files/file/download", expiresIn: 0 });
    expect(state.signed).not.toHaveBeenCalled();
    state.access = false;
    expect((await publicFile()).code).toBe(404);
    state.access = true;
    state.row.status = "missing";
    expect((await publicFile()).code).toBe(404);
    state.row = undefined;
    expect((await publicFile()).code).toBe(404);
  });
});
