import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getEnvironmentVariable,
  init_env_registry,
  registerEnvironmentVariable
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/files/base.ts
var FileSystemNotConfiguredError, FileSystemOperationError, DirectoryNotEmptyError, DestinationExistsError, FilePathTraversalError;
var init_base = __esm({
  "server/services/files/base.ts"() {
    "use strict";
    FileSystemNotConfiguredError = class extends Error {
      constructor(fileSystemId) {
        super(
          `Filesystem "${fileSystemId}" is not configured. An operator must define it in the FILESYSTEMS environment variable before its files can be accessed.`
        );
        this.fileSystemId = fileSystemId;
        this.name = "FileSystemNotConfiguredError";
      }
    };
    FileSystemOperationError = class extends Error {
      constructor(message, fileSystemId, cause) {
        super(message);
        this.fileSystemId = fileSystemId;
        this.cause = cause;
        this.name = "FileSystemOperationError";
      }
    };
    DirectoryNotEmptyError = class extends Error {
      constructor(directoryPath) {
        super(`Directory is not empty: ${directoryPath}`);
        this.directoryPath = directoryPath;
        this.name = "DirectoryNotEmptyError";
      }
    };
    DestinationExistsError = class extends Error {
      constructor(destinationPath) {
        super(`Destination already exists: ${destinationPath}`);
        this.destinationPath = destinationPath;
        this.name = "DestinationExistsError";
      }
    };
    FilePathTraversalError = class extends Error {
      constructor(attemptedPath) {
        super(`Refusing to access path outside the filesystem base directory`);
        this.attemptedPath = attemptedPath;
        this.name = "FilePathTraversalError";
      }
    };
  }
});

// server/services/files/local-path-policy.ts
import { lstatSync, realpathSync } from "node:fs";
import * as path from "node:path";
function assertNotSensitive(candidate) {
  if (candidate === path.parse(candidate).root || sensitiveTrees.some((tree) => candidate === tree || candidate.startsWith(tree + path.sep))) {
    throw new Error(
      `Local filesystem path "${candidate}" is prohibited: / and the system trees /proc, /sys, /dev, /etc, /run (including /var/run aliases) cannot be used.`
    );
  }
}
function resolveLocalPhysicalPath(absolutePath) {
  let ancestor = absolutePath;
  const missing = [];
  for (; ; ) {
    try {
      return path.join(realpathSync(ancestor), ...missing);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      try {
        lstatSync(ancestor);
      } catch (statError) {
        if (statError.code !== "ENOENT") throw statError;
        const parent = path.dirname(ancestor);
        if (parent === ancestor) throw error;
        missing.unshift(path.basename(ancestor));
        ancestor = parent;
        continue;
      }
      throw new Error(`Local filesystem path "${ancestor}" cannot be physically resolved (dangling symlink).`);
    }
  }
}
function assertLocalPathAllowed(input) {
  if (!path.isAbsolute(input) || input.includes("\0")) {
    throw new Error("Local filesystem path must be absolute and contain no NUL bytes.");
  }
  const absolute = path.resolve(input);
  assertNotSensitive(absolute);
  const physical = resolveLocalPhysicalPath(absolute);
  assertNotSensitive(physical);
  return physical;
}
var sensitiveTrees;
var init_local_path_policy = __esm({
  "server/services/files/local-path-policy.ts"() {
    "use strict";
    sensitiveTrees = ["/proc", "/sys", "/dev", "/etc", "/run", "/var/run"];
  }
});

// server/services/files/config.ts
import { z } from "zod";
function resolveSecretSettings(fsId, settings) {
  const resolved = {};
  for (const [key, value] of Object.entries(settings)) {
    if (key.endsWith("_secret")) {
      if (typeof value !== "string" || !value) {
        throw new Error(
          `FILESYSTEMS: filesystem "${fsId}" setting "${key}" must name an environment variable`
        );
      }
      registerEnvironmentVariable({
        name: value,
        description: `Secret referenced by FILESYSTEMS filesystem "${fsId}" setting "${key}".`,
        secret: true,
        category: "core"
      });
      const secretValue = getEnvironmentVariable(value);
      if (secretValue === void 0 || secretValue === "") {
        throw new Error(
          `FILESYSTEMS: filesystem "${fsId}" references secret "${value}" (via "${key}") but that environment variable is not set`
        );
      }
      resolved[key.slice(0, -"_secret".length)] = secretValue;
    } else {
      resolved[key] = value;
    }
  }
  return resolved;
}
function parseFileSystemsEnv(raw = getEnvironmentVariable("FILESYSTEMS")) {
  const configs2 = /* @__PURE__ */ new Map();
  if (raw === void 0 || raw.trim() === "") return configs2;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `FILESYSTEMS environment variable is not valid JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("FILESYSTEMS must be a JSON object keyed by filesystem id");
  }
  for (const [id, rawEntry] of Object.entries(parsed)) {
    const idResult = fileSystemIdSchema.safeParse(id);
    if (!idResult.success) {
      throw new Error(`FILESYSTEMS: invalid filesystem id "${id}": ${idResult.error.issues[0]?.message}`);
    }
    const entryResult = rawFileSystemSchema.safeParse(rawEntry);
    if (!entryResult.success) {
      const detail = entryResult.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
      throw new Error(`FILESYSTEMS: filesystem "${id}" is malformed \u2014 ${detail}`);
    }
    const entry = entryResult.data;
    const resolvedSettings = resolveSecretSettings(id, entry.provider_settings);
    const settingsResult = providerSettingsValidators[entry.provider].safeParse(resolvedSettings);
    if (!settingsResult.success) {
      const detail = settingsResult.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
      throw new Error(
        `FILESYSTEMS: filesystem "${id}" has invalid ${entry.provider} provider settings \u2014 ${detail}`
      );
    }
    if (entry.provider === "local") {
      try {
        assertLocalPathAllowed(settingsResult.data.base_path);
      } catch (error) {
        throw new Error(
          `FILESYSTEMS: filesystem "${id}" has invalid local provider settings \u2014 base_path: ` + (error instanceof Error ? error.message : String(error))
        );
      }
    }
    configs2.set(id, {
      id,
      name: entry.name,
      description: entry.description,
      access: entry.access,
      provider: entry.provider,
      settings: settingsResult.data
    });
  }
  logger.info(`Parsed ${configs2.size} filesystem(s) from FILESYSTEMS`, {
    service: SERVICE,
    fileSystems: Array.from(configs2.keys())
  });
  return configs2;
}
var SERVICE, replitSettingsSchema, s3SettingsSchema, localSettingsSchema, rawFileSystemSchema, fileSystemIdSchema, providerSettingsValidators;
var init_config = __esm({
  "server/services/files/config.ts"() {
    "use strict";
    init_logger();
    init_env_registry();
    init_local_path_policy();
    SERVICE = "filesystems";
    replitSettingsSchema = z.object({
      bucket_id: z.string().min(1, "replit provider requires provider_settings.bucket_id")
    });
    s3SettingsSchema = z.object({
      bucket: z.string().min(1),
      region: z.string().min(1),
      endpoint: z.string().url().optional(),
      force_path_style: z.boolean().optional(),
      prefix: z.string().optional(),
      access_key_id: z.string().min(1),
      secret_access_key: z.string().min(1)
    });
    localSettingsSchema = z.object({
      base_path: z.string().min(1).refine((p) => p.startsWith("/"), "local provider base_path must be an absolute path")
    });
    rawFileSystemSchema = z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      access: z.enum(["public", "private"]),
      provider: z.enum(["replit", "s3", "local"]),
      provider_settings: z.record(z.unknown()).default({})
    });
    fileSystemIdSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/i, "filesystem ids must be alphanumeric with - or _");
    providerSettingsValidators = {
      replit: replitSettingsSchema,
      s3: s3SettingsSchema,
      local: localSettingsSchema
    };
  }
});

// server/services/files/providers/local.ts
import * as fs from "fs/promises";
import * as path2 from "path";
var LocalFileSystemProvider;
var init_local = __esm({
  "server/services/files/providers/local.ts"() {
    "use strict";
    init_local_path_policy();
    init_base();
    LocalFileSystemProvider = class {
      constructor(fileSystemId, settings) {
        this.fileSystemId = fileSystemId;
        this.kind = "local";
        this.supportsDirectories = true;
        this.supportsRename = true;
        assertLocalPathAllowed(settings.base_path);
        this.basePath = path2.resolve(settings.base_path);
      }
      /** Lexical jail: resolve a storage path inside base_path or throw. */
      resolveSafe(storagePath) {
        assertLocalPathAllowed(this.basePath);
        if (storagePath.includes("\0")) {
          throw new FilePathTraversalError(storagePath);
        }
        const relative2 = storagePath.replace(/^\/+/, "");
        const resolved = path2.resolve(this.basePath, relative2);
        if (resolved !== this.basePath && !resolved.startsWith(this.basePath + path2.sep)) {
          throw new FilePathTraversalError(storagePath);
        }
        assertLocalPathAllowed(resolved);
        return resolved;
      }
      /** The physical (symlink-resolved) base directory. */
      async realBase() {
        return assertLocalPathAllowed(this.basePath);
      }
      async isWithinRealBase(realTarget) {
        const base = await this.realBase();
        return realTarget === base || realTarget.startsWith(base + path2.sep);
      }
      /**
       * Symlink-aware jail for an EXISTING path: the entry itself must not be a
       * symlink, and its physical location (after resolving any symlinked parent
       * directories) must remain inside base_path.
       */
      async assertRealContained(abs, storagePath) {
        const lst = await fs.lstat(abs);
        if (lst.isSymbolicLink()) {
          throw new FilePathTraversalError(storagePath);
        }
        const real = await fs.realpath(abs);
        assertLocalPathAllowed(real);
        if (!await this.isWithinRealBase(real)) {
          throw new FilePathTraversalError(storagePath);
        }
      }
      /**
       * Symlink-aware jail for a path being CREATED: the nearest existing
       * ancestor directory must physically live inside base_path, and an existing
       * target must not be a symlink.
       */
      async assertWriteContained(abs, storagePath) {
        try {
          const lst = await fs.lstat(abs);
          if (lst.isSymbolicLink()) throw new FilePathTraversalError(storagePath);
        } catch (error) {
          if (error instanceof FilePathTraversalError) throw error;
          if (error?.code !== "ENOENT") throw error;
        }
        const real = assertLocalPathAllowed(abs);
        if (!await this.isWithinRealBase(real)) {
          throw new FilePathTraversalError(storagePath);
        }
      }
      async read(storagePath) {
        const abs = this.resolveSafe(storagePath);
        try {
          await this.assertRealContained(abs, storagePath);
          return await fs.readFile(abs);
        } catch (error) {
          if (error instanceof FilePathTraversalError) throw error;
          if (error?.code === "ENOENT") {
            throw new FileSystemOperationError(`File not found: ${storagePath}`, this.fileSystemId, error);
          }
          throw new FileSystemOperationError(
            `Failed to read file: ${error?.message ?? error}`,
            this.fileSystemId,
            error
          );
        }
      }
      async write(storagePath, content) {
        const abs = this.resolveSafe(storagePath);
        try {
          await this.assertWriteContained(abs, storagePath);
          await fs.mkdir(path2.dirname(abs), { recursive: true });
          await this.assertWriteContained(abs, storagePath);
          await fs.writeFile(abs, content);
        } catch (error) {
          if (error instanceof FilePathTraversalError) throw error;
          throw new FileSystemOperationError(
            `Failed to write file: ${error?.message ?? error}`,
            this.fileSystemId,
            error
          );
        }
      }
      async delete(storagePath) {
        const abs = this.resolveSafe(storagePath);
        try {
          await this.assertRealContained(abs, storagePath);
          await fs.unlink(abs);
        } catch (error) {
          if (error instanceof FilePathTraversalError) throw error;
          if (error?.code === "ENOENT") return;
          throw new FileSystemOperationError(
            `Failed to delete file: ${error?.message ?? error}`,
            this.fileSystemId,
            error
          );
        }
      }
      async stat(storagePath) {
        const abs = this.resolveSafe(storagePath);
        try {
          await this.assertRealContained(abs, storagePath);
          const s = await fs.stat(abs);
          if (!s.isFile()) return null;
          return { size: s.size, lastModified: s.mtime };
        } catch (error) {
          if (error instanceof FilePathTraversalError) throw error;
          if (error?.code === "ENOENT") return null;
          throw new FileSystemOperationError(
            `Failed to stat file: ${error?.message ?? error}`,
            this.fileSystemId,
            error
          );
        }
      }
      /**
       * Cursor-based listing: walks the tree depth-first in sorted order and
       * uses "last path returned" as the cursor. Symlinks (files or directories)
       * are skipped entirely — they are never created by this provider and could
       * point outside the jail.
       */
      async list(opts) {
        this.resolveSafe(".");
        if (opts?.prefix) this.resolveSafe(opts.prefix);
        if (opts?.delimiter) {
          return this.listLevel(opts);
        }
        const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 1e3);
        const prefix = opts?.prefix?.replace(/^\/+/, "") ?? "";
        const after = opts?.cursor;
        const entries = [];
        const walk = async (dir) => {
          let names;
          try {
            this.resolveSafe(path2.relative(this.basePath, dir));
            if (!await this.isWithinRealBase(await fs.realpath(dir))) {
              throw new FilePathTraversalError(dir);
            }
            names = (await fs.readdir(dir)).sort();
          } catch (error) {
            if (error?.code === "ENOENT") return false;
            throw new FileSystemOperationError(
              `Failed to list directory: ${error?.message ?? error}`,
              this.fileSystemId,
              error
            );
          }
          for (const name of names) {
            const abs = path2.join(dir, name);
            const rel = path2.relative(this.basePath, abs).split(path2.sep).join("/");
            const s = await fs.lstat(abs);
            if (s.isSymbolicLink()) continue;
            await this.assertRealContained(abs, rel);
            if (s.isDirectory()) {
              if (prefix && !rel.startsWith(prefix) && !prefix.startsWith(rel + "/")) continue;
              if (await walk(abs)) return true;
            } else if (s.isFile()) {
              if (prefix && !rel.startsWith(prefix)) continue;
              if (after && rel <= after) continue;
              entries.push({ path: rel, size: s.size, lastModified: s.mtime });
              if (entries.length >= limit) return true;
            }
          }
          return false;
        };
        const truncated = await walk(this.basePath);
        return {
          entries,
          cursor: truncated ? entries[entries.length - 1]?.path : void 0
        };
      }
      /**
       * Delimiter mode: single-level readdir of the prefix directory. Returns
       * files directly in the directory plus immediate sub-directories. Symlinks
       * are skipped (same jail rule as the recursive walk). No pagination — a
       * single directory level is returned whole.
       */
      async listLevel(opts) {
        const dir = (opts.prefix ?? "").replace(/^\/+|\/+$/g, "");
        const abs = this.resolveSafe(dir || ".");
        const entries = [];
        const directories = [];
        let names;
        try {
          if (dir) await this.assertRealContained(abs, dir);
          else if (!await this.isWithinRealBase(await fs.realpath(abs))) {
            throw new FilePathTraversalError(dir);
          }
          names = (await fs.readdir(abs)).sort();
        } catch (error) {
          if (error instanceof FilePathTraversalError) throw error;
          if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
            return { entries: [], directories: [] };
          }
          throw new FileSystemOperationError(
            `Failed to list directory: ${error?.message ?? error}`,
            this.fileSystemId,
            error
          );
        }
        for (const name of names) {
          const childAbs = path2.join(abs, name);
          const rel = dir ? `${dir}/${name}` : name;
          const s = await fs.lstat(childAbs);
          if (s.isSymbolicLink()) continue;
          await this.assertRealContained(childAbs, rel);
          if (s.isDirectory()) {
            directories.push(rel);
          } else if (s.isFile()) {
            entries.push({ path: rel, size: s.size, lastModified: s.mtime });
          }
        }
        return { entries, directories };
      }
      async mkdir(storagePath) {
        const dir = storagePath.replace(/^\/+|\/+$/g, "");
        if (!dir) {
          throw new FileSystemOperationError("Directory path is required", this.fileSystemId);
        }
        const abs = this.resolveSafe(dir);
        try {
          await this.assertWriteContained(abs, dir);
          await fs.mkdir(abs, { recursive: true });
          await this.assertRealContained(abs, dir);
        } catch (error) {
          if (error instanceof FilePathTraversalError) throw error;
          throw new FileSystemOperationError(
            `Failed to create directory: ${error?.message ?? error}`,
            this.fileSystemId,
            error
          );
        }
      }
      async rmdir(storagePath) {
        const dir = storagePath.replace(/^\/+|\/+$/g, "");
        if (!dir) {
          throw new FileSystemOperationError("Directory path is required", this.fileSystemId);
        }
        const abs = this.resolveSafe(dir);
        try {
          await this.assertRealContained(abs, dir);
          await fs.rmdir(abs);
        } catch (error) {
          if (error instanceof FilePathTraversalError) throw error;
          if (error?.code === "ENOTEMPTY" || error?.code === "EEXIST") {
            throw new DirectoryNotEmptyError(dir);
          }
          if (error?.code === "ENOENT") return;
          throw new FileSystemOperationError(
            `Failed to remove directory: ${error?.message ?? error}`,
            this.fileSystemId,
            error
          );
        }
      }
      /**
       * Shared jailed rename: source must exist inside the jail, destination
       * must not exist, destination's parent chain must stay inside the jail.
       */
      async renameJailed(fromPath, toPath) {
        const fromAbs = this.resolveSafe(fromPath);
        const toAbs = this.resolveSafe(toPath);
        try {
          await this.assertRealContained(fromAbs, fromPath);
          await this.assertWriteContained(toAbs, toPath);
          try {
            await fs.lstat(toAbs);
            throw new DestinationExistsError(toPath);
          } catch (error) {
            if (error instanceof DestinationExistsError) throw error;
            if (error?.code !== "ENOENT") throw error;
          }
          await fs.mkdir(path2.dirname(toAbs), { recursive: true });
          await this.assertWriteContained(toAbs, toPath);
          await fs.rename(fromAbs, toAbs);
        } catch (error) {
          if (error instanceof FilePathTraversalError || error instanceof DestinationExistsError) {
            throw error;
          }
          if (error?.code === "ENOENT") {
            throw new FileSystemOperationError(`Source not found: ${fromPath}`, this.fileSystemId, error);
          }
          throw new FileSystemOperationError(
            `Failed to rename: ${error?.message ?? error}`,
            this.fileSystemId,
            error
          );
        }
      }
      async rename(fromPath, toPath) {
        await this.renameJailed(fromPath, toPath);
      }
      async renameDirectory(fromPath, toPath) {
        await this.renameJailed(
          fromPath.replace(/^\/+|\/+$/g, ""),
          toPath.replace(/^\/+|\/+$/g, "")
        );
      }
      async getSignedUrl(storagePath = ".") {
        this.resolveSafe(storagePath);
        return null;
      }
    };
  }
});

// server/services/objectStorage.ts
function ensureBucketId() {
  if (!bucketId) {
    throw new ObjectStorageNotConfiguredError(
      'Object Storage is not configured. Please open the "Object Storage" tool in your Replit workspace and create a storage bucket, then set the DEFAULT_OBJECT_STORAGE_BUCKET_ID environment variable.'
    );
  }
  return bucketId;
}
async function checkStorageServiceAvailable() {
  try {
    const response = await fetch(`${REPLIT_SIDECAR_ENDPOINT}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(5e3)
    });
    if (response.ok) {
      return { available: true };
    }
    return {
      available: false,
      error: `Storage service returned status ${response.status}`
    };
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === "AbortError" || error.message.includes("timeout")) {
        return {
          available: false,
          error: "Storage service connection timed out"
        };
      }
      if (error.message.includes("ECONNREFUSED") || error.message.includes("fetch failed")) {
        return {
          available: false,
          error: "Cannot connect to storage service - the Replit storage sidecar is not running"
        };
      }
    }
    return {
      available: false,
      error: "Storage service is unavailable"
    };
  }
}
function parseObjectPath(path3) {
  if (!path3.startsWith("/")) {
    path3 = `/${path3}`;
  }
  const pathParts = path3.split("/");
  if (pathParts.length < 3) {
    throw new Error("Invalid path: must contain at least a bucket name");
  }
  const bucketName = pathParts[1];
  const objectName = pathParts.slice(2).join("/");
  return { bucketName, objectName };
}
async function signObjectURL({
  bucketName,
  objectName,
  method,
  ttlSec
}) {
  const request = {
    bucket_name: bucketName,
    object_name: objectName,
    method,
    expires_at: new Date(Date.now() + ttlSec * 1e3).toISOString()
  };
  let response;
  try {
    response = await fetch(
      `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(1e4)
      }
    );
  } catch (error) {
    const serviceCheck = await checkStorageServiceAvailable();
    if (!serviceCheck.available) {
      throw new ObjectStorageConnectionError(
        `Object Storage is not available: ${serviceCheck.error}. Please ensure Object Storage is configured in your Replit workspace by opening the "Object Storage" tool in the sidebar.`
      );
    }
    throw new ObjectStorageConnectionError(
      `Failed to connect to Object Storage service: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
  if (!response.ok) {
    let errorDetails = "";
    try {
      const errorBody = await response.text();
      if (errorBody) {
        errorDetails = `: ${errorBody}`;
      }
    } catch {
    }
    if (response.status === 401) {
      throw new ObjectStorageConnectionError(
        `Object Storage authentication failed. The storage bucket "${bucketName}" may not exist or is not accessible. Please open the "Object Storage" tool in your Replit workspace and verify that a bucket named "${bucketName}" exists and is properly configured.`,
        401
      );
    }
    if (response.status === 404) {
      throw new ObjectStorageConnectionError(
        `Object Storage bucket "${bucketName}" was not found. Please open the "Object Storage" tool in your Replit workspace and create a bucket, then update the DEFAULT_OBJECT_STORAGE_BUCKET_ID environment variable.`,
        404
      );
    }
    if (response.status >= 500) {
      throw new ObjectStorageConnectionError(
        `Object Storage service error (${response.status}). This may be a temporary issue with Replit's storage infrastructure. Please try again in a few moments.`,
        response.status
      );
    }
    throw new ObjectStorageConnectionError(
      `Object Storage request failed with status ${response.status}${errorDetails}`,
      response.status
    );
  }
  const { signed_url: signedURL } = await response.json();
  return signedURL;
}
var REPLIT_SIDECAR_ENDPOINT, bucketId, publicPaths, privateDir, ObjectStorageNotConfiguredError, ObjectStorageConnectionError, ObjectStorageService, objectStorageService;
var init_objectStorage = __esm({
  "server/services/objectStorage.ts"() {
    "use strict";
    init_env_registry();
    REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";
    bucketId = getEnvironmentVariable("DEFAULT_OBJECT_STORAGE_BUCKET_ID");
    publicPaths = getEnvironmentVariable("PUBLIC_OBJECT_SEARCH_PATHS")?.split(",") || ["public"];
    privateDir = getEnvironmentVariable("PRIVATE_OBJECT_DIR") || ".private";
    ObjectStorageNotConfiguredError = class extends Error {
      constructor(message) {
        super(message);
        this.name = "ObjectStorageNotConfiguredError";
      }
    };
    ObjectStorageConnectionError = class extends Error {
      constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        this.name = "ObjectStorageConnectionError";
      }
    };
    ObjectStorageService = class {
      /**
       * When constructed with an explicit bucketId (the files-service replit
       * provider does this), that bucket is used; otherwise falls back to the
       * legacy DEFAULT_OBJECT_STORAGE_BUCKET_ID env var.
       */
      constructor(explicitBucketId) {
        this.explicitBucketId = explicitBucketId;
      }
      bucket() {
        return this.explicitBucketId ?? ensureBucketId();
      }
      async uploadFile(options) {
        const { fileName, fileContent, mimeType, accessLevel, customPath } = options;
        const directory = accessLevel === "public" ? publicPaths[0] : privateDir;
        const storagePath = customPath || `${directory}/${Date.now()}-${fileName}`;
        const fullPath = `/${this.bucket()}/${storagePath}`;
        const { bucketName, objectName } = parseObjectPath(fullPath);
        const signedUrl = await signObjectURL({
          bucketName,
          objectName,
          method: "PUT",
          ttlSec: 900
          // 15 minutes
        });
        const uploadResponse = await fetch(signedUrl, {
          method: "PUT",
          headers: {
            "Content-Type": mimeType || "application/octet-stream"
          },
          body: fileContent
        });
        if (!uploadResponse.ok) {
          throw new Error(`Failed to upload file: ${uploadResponse.status} ${uploadResponse.statusText}`);
        }
        return {
          storagePath,
          size: fileContent.length
        };
      }
      async downloadFile(storagePath) {
        const fullPath = `/${this.bucket()}/${storagePath}`;
        const { bucketName, objectName } = parseObjectPath(fullPath);
        const signedUrl = await signObjectURL({
          bucketName,
          objectName,
          method: "GET",
          ttlSec: 900
        });
        const response = await fetch(signedUrl);
        if (!response.ok) {
          throw new Error("File not found or empty");
        }
        const arrayBuffer = await response.arrayBuffer();
        return Buffer.from(arrayBuffer);
      }
      async deleteFile(storagePath) {
        const fullPath = `/${this.bucket()}/${storagePath}`;
        const { bucketName, objectName } = parseObjectPath(fullPath);
        const signedUrl = await signObjectURL({
          bucketName,
          objectName,
          method: "DELETE",
          ttlSec: 900
        });
        const response = await fetch(signedUrl, {
          method: "DELETE"
        });
        if (!response.ok) {
          throw new Error(`Failed to delete file: ${response.status} ${response.statusText}`);
        }
      }
      async getFileMetadata(storagePath) {
        const fullPath = `/${this.bucket()}/${storagePath}`;
        const { bucketName, objectName } = parseObjectPath(fullPath);
        const signedUrl = await signObjectURL({
          bucketName,
          objectName,
          method: "HEAD",
          ttlSec: 900
        });
        const response = await fetch(signedUrl, {
          method: "HEAD"
        });
        if (response.status === 404) {
          throw new Error("File not found");
        }
        if (!response.ok) {
          throw new ObjectStorageConnectionError(
            `Metadata request for "${storagePath}" failed with HTTP ${response.status}`
          );
        }
        const contentLength = response.headers.get("content-length");
        const contentType = response.headers.get("content-type");
        const lastModified = response.headers.get("last-modified");
        return {
          fileName: storagePath.split("/").pop() || storagePath,
          storagePath,
          size: contentLength ? parseInt(contentLength) : 0,
          mimeType: contentType || void 0,
          lastModified: lastModified ? new Date(lastModified) : void 0
        };
      }
      async generateSignedUrl(storagePath, expiresIn = 3600) {
        const fullPath = `/${this.bucket()}/${storagePath}`;
        const { bucketName, objectName } = parseObjectPath(fullPath);
        return await signObjectURL({
          bucketName,
          objectName,
          method: "GET",
          ttlSec: expiresIn
        });
      }
      async listFiles(prefix) {
        throw new Error("File listing requires database metadata tracking - use storage.files.list() instead");
      }
      async fileExists(storagePath) {
        try {
          await this.getFileMetadata(storagePath);
          return true;
        } catch (error) {
          return false;
        }
      }
    };
    objectStorageService = new ObjectStorageService();
  }
});

// server/services/files/providers/replit.ts
var ReplitFileSystemProvider;
var init_replit = __esm({
  "server/services/files/providers/replit.ts"() {
    "use strict";
    init_objectStorage();
    init_base();
    ReplitFileSystemProvider = class {
      constructor(fileSystemId, settings) {
        this.fileSystemId = fileSystemId;
        this.kind = "replit";
        this.objectStorage = new ObjectStorageService(settings.bucket_id);
      }
      async read(path3) {
        try {
          return await this.objectStorage.downloadFile(path3);
        } catch (error) {
          throw new FileSystemOperationError(
            `Failed to read "${path3}": ${error instanceof Error ? error.message : String(error)}`,
            this.fileSystemId,
            error
          );
        }
      }
      async write(path3, content, opts) {
        try {
          await this.objectStorage.uploadFile({
            fileName: path3.split("/").pop() || path3,
            fileContent: content,
            mimeType: opts?.mimeType,
            accessLevel: "private",
            // ignored — customPath pins the exact object key
            customPath: path3
          });
        } catch (error) {
          throw new FileSystemOperationError(
            `Failed to write "${path3}": ${error instanceof Error ? error.message : String(error)}`,
            this.fileSystemId,
            error
          );
        }
      }
      async delete(path3) {
        try {
          await this.objectStorage.deleteFile(path3);
        } catch (error) {
          const exists = await this.objectStorage.fileExists(path3).catch(() => true);
          if (!exists) return;
          throw new FileSystemOperationError(
            `Failed to delete "${path3}": ${error instanceof Error ? error.message : String(error)}`,
            this.fileSystemId,
            error
          );
        }
      }
      async stat(path3) {
        try {
          const meta = await this.objectStorage.getFileMetadata(path3);
          return { size: meta.size, mimeType: meta.mimeType, lastModified: meta.lastModified };
        } catch (error) {
          if (error instanceof Error && error.message === "File not found") {
            return null;
          }
          throw new FileSystemOperationError(
            `Failed to stat "${path3}": ${error instanceof Error ? error.message : String(error)}`,
            this.fileSystemId,
            error
          );
        }
      }
      async list(_opts) {
        throw new FileSystemOperationError(
          "The replit provider does not support listing; use the files table (storage.files.list) instead.",
          this.fileSystemId
        );
      }
      async getSignedUrl(path3, expiresInSeconds) {
        return this.objectStorage.generateSignedUrl(path3, expiresInSeconds);
      }
    };
  }
});

// server/services/files/providers/s3.ts
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  CopyObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
var S3FileSystemProvider;
var init_s3 = __esm({
  "server/services/files/providers/s3.ts"() {
    "use strict";
    init_base();
    S3FileSystemProvider = class {
      constructor(fileSystemId, settings) {
        this.fileSystemId = fileSystemId;
        this.kind = "s3";
        this.supportsDirectories = true;
        this.supportsRename = true;
        this.bucket = settings.bucket;
        this.prefix = settings.prefix ? settings.prefix.replace(/^\/+|\/+$/g, "") + "/" : "";
        this.client = new S3Client({
          region: settings.region,
          ...settings.endpoint ? { endpoint: settings.endpoint } : {},
          ...settings.force_path_style ? { forcePathStyle: true } : {},
          credentials: {
            accessKeyId: settings.access_key_id,
            secretAccessKey: settings.secret_access_key
          }
        });
      }
      key(path3) {
        return this.prefix + path3.replace(/^\/+/, "");
      }
      wrap(op, path3, error) {
        return new FileSystemOperationError(
          `S3 ${op} failed for "${path3}": ${error instanceof Error ? error.message : String(error)}`,
          this.fileSystemId,
          error
        );
      }
      async read(path3) {
        try {
          const out = await this.client.send(
            new GetObjectCommand({ Bucket: this.bucket, Key: this.key(path3) })
          );
          const bytes = await out.Body?.transformToByteArray();
          if (!bytes) throw new Error("empty response body");
          return Buffer.from(bytes);
        } catch (error) {
          throw this.wrap("read", path3, error);
        }
      }
      async write(path3, content, opts) {
        try {
          await this.client.send(
            new PutObjectCommand({
              Bucket: this.bucket,
              Key: this.key(path3),
              Body: content,
              ContentType: opts?.mimeType || "application/octet-stream"
            })
          );
        } catch (error) {
          throw this.wrap("write", path3, error);
        }
      }
      async delete(path3) {
        try {
          await this.client.send(
            new DeleteObjectCommand({ Bucket: this.bucket, Key: this.key(path3) })
          );
        } catch (error) {
          throw this.wrap("delete", path3, error);
        }
      }
      async stat(path3) {
        try {
          const out = await this.client.send(
            new HeadObjectCommand({ Bucket: this.bucket, Key: this.key(path3) })
          );
          return {
            size: out.ContentLength ?? 0,
            mimeType: out.ContentType,
            lastModified: out.LastModified
          };
        } catch (error) {
          if (error?.$metadata?.httpStatusCode === 404 || error?.name === "NotFound") return null;
          throw this.wrap("stat", path3, error);
        }
      }
      /** Zero-byte keys ending in "/" are directory markers, never files. */
      isDirectoryMarker(o) {
        return !!o.Key && o.Key.endsWith("/") && (o.Size ?? 0) === 0;
      }
      async list(opts) {
        try {
          let requestPrefix = opts?.prefix?.replace(/^\/+/, "") ?? "";
          if (opts?.delimiter && requestPrefix && !requestPrefix.endsWith("/")) {
            requestPrefix += "/";
          }
          const out = await this.client.send(
            new ListObjectsV2Command({
              Bucket: this.bucket,
              Prefix: this.prefix + requestPrefix,
              ...opts?.delimiter ? { Delimiter: "/" } : {},
              ContinuationToken: opts?.cursor,
              MaxKeys: Math.min(Math.max(opts?.limit ?? 100, 1), 1e3)
            })
          );
          const page = {
            entries: (out.Contents ?? []).filter((o) => o.Key && !this.isDirectoryMarker(o)).map((o) => ({
              path: this.prefix ? o.Key.slice(this.prefix.length) : o.Key,
              size: o.Size ?? 0,
              lastModified: o.LastModified
            })),
            cursor: out.IsTruncated ? out.NextContinuationToken : void 0
          };
          if (opts?.delimiter) {
            page.directories = (out.CommonPrefixes ?? []).map((p) => p.Prefix).filter((p) => !!p).map((p) => (this.prefix ? p.slice(this.prefix.length) : p).replace(/\/+$/, "")).filter((p) => p.length > 0);
          }
          return page;
        } catch (error) {
          throw this.wrap("list", opts?.prefix ?? "", error);
        }
      }
      async mkdir(path3) {
        const dir = path3.replace(/^\/+|\/+$/g, "");
        if (!dir) throw new FileSystemOperationError("Directory path is required", this.fileSystemId);
        try {
          await this.client.send(
            new PutObjectCommand({
              Bucket: this.bucket,
              Key: this.key(dir) + "/",
              Body: Buffer.alloc(0),
              ContentType: "application/x-directory"
            })
          );
        } catch (error) {
          throw this.wrap("mkdir", dir, error);
        }
      }
      async rmdir(path3) {
        const dir = path3.replace(/^\/+|\/+$/g, "");
        if (!dir) throw new FileSystemOperationError("Directory path is required", this.fileSystemId);
        const markerKey = this.key(dir) + "/";
        try {
          const out = await this.client.send(
            new ListObjectsV2Command({
              Bucket: this.bucket,
              Prefix: markerKey,
              MaxKeys: 2
            })
          );
          const others = (out.Contents ?? []).filter((o) => o.Key && o.Key !== markerKey);
          if (others.length > 0 || out.IsTruncated) {
            throw new DirectoryNotEmptyError(dir);
          }
          await this.client.send(
            new DeleteObjectCommand({ Bucket: this.bucket, Key: markerKey })
          );
        } catch (error) {
          if (error instanceof DirectoryNotEmptyError) throw error;
          throw this.wrap("rmdir", dir, error);
        }
      }
      /** Copy one key then delete the original (S3 has no native rename). */
      async copyThenDelete(fromKey, toKey) {
        await this.client.send(
          new CopyObjectCommand({
            Bucket: this.bucket,
            CopySource: encodeURIComponent(`${this.bucket}/${fromKey}`).replace(/%2F/g, "/"),
            Key: toKey
          })
        );
        await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: fromKey }));
      }
      async rename(fromPath, toPath) {
        try {
          const existing = await this.stat(toPath);
          if (existing) throw new DestinationExistsError(toPath);
          await this.copyThenDelete(this.key(fromPath), this.key(toPath));
        } catch (error) {
          if (error instanceof DestinationExistsError) throw error;
          throw this.wrap("rename", fromPath, error);
        }
      }
      /**
       * Recursive prefix move: copy every key under fromPath/ (including any
       * zero-byte directory markers) to the new prefix, then delete the
       * originals. Not atomic — a mid-move failure leaves both prefixes
       * partially populated, surfaced to the operator via the thrown error.
       */
      async renameDirectory(fromPath, toPath) {
        const from = fromPath.replace(/^\/+|\/+$/g, "");
        const to = toPath.replace(/^\/+|\/+$/g, "");
        if (!from || !to) {
          throw new FileSystemOperationError("Directory path is required", this.fileSystemId);
        }
        const fromPrefix = this.key(from) + "/";
        const toPrefix = this.key(to) + "/";
        try {
          const destCheck = await this.client.send(
            new ListObjectsV2Command({ Bucket: this.bucket, Prefix: toPrefix, MaxKeys: 1 })
          );
          if ((destCheck.KeyCount ?? 0) > 0) {
            throw new DestinationExistsError(to);
          }
          let cursor;
          do {
            const out = await this.client.send(
              new ListObjectsV2Command({
                Bucket: this.bucket,
                Prefix: fromPrefix,
                ContinuationToken: cursor,
                MaxKeys: 1e3
              })
            );
            for (const o of out.Contents ?? []) {
              if (!o.Key) continue;
              const suffix = o.Key.slice(fromPrefix.length);
              await this.copyThenDelete(o.Key, toPrefix + suffix);
            }
            cursor = out.IsTruncated ? out.NextContinuationToken : void 0;
          } while (cursor);
        } catch (error) {
          if (error instanceof DestinationExistsError) throw error;
          throw this.wrap("renameDirectory", from, error);
        }
      }
      async getSignedUrl(path3, expiresInSeconds) {
        try {
          return await getSignedUrl(
            this.client,
            new GetObjectCommand({ Bucket: this.bucket, Key: this.key(path3) }),
            { expiresIn: expiresInSeconds }
          );
        } catch (error) {
          throw this.wrap("sign", path3, error);
        }
      }
    };
  }
});

// server/services/files/registry.ts
function buildProvider(config) {
  switch (config.provider) {
    case "replit":
      return new ReplitFileSystemProvider(config.id, config.settings);
    case "s3":
      return new S3FileSystemProvider(config.id, config.settings);
    case "local":
      return new LocalFileSystemProvider(config.id, config.settings);
  }
}
function ensureLoaded() {
  if (!configs) {
    configs = parseFileSystemsEnv();
  }
  return configs;
}
function initFileSystems(dbReferencedIds = []) {
  const candidate = parseFileSystemsEnv();
  configs = candidate;
  providers.clear();
  const missing = dbReferencedIds.filter((id) => !configs.has(id));
  if (missing.length > 0) {
    logger.warn(
      `Files in the database reference filesystem(s) not present in FILESYSTEMS: ${missing.join(", ")}. Those files exist as records but their contents are NOT accessible until an operator configures the filesystem(s) in the environment.`,
      { service: SERVICE2, missingFileSystems: missing }
    );
  }
}
function isFileSystemConfigured(fileSystemId) {
  return ensureLoaded().has(fileSystemId);
}
function getFileSystemConfig(fileSystemId) {
  const config = ensureLoaded().get(fileSystemId);
  if (!config) throw new FileSystemNotConfiguredError(fileSystemId);
  return config;
}
function listFileSystemConfigs() {
  return Array.from(ensureLoaded().values());
}
function getFileSystemProvider(fileSystemId) {
  const cached = providers.get(fileSystemId);
  if (cached) return cached;
  const provider = buildProvider(getFileSystemConfig(fileSystemId));
  providers.set(fileSystemId, provider);
  return provider;
}
var SERVICE2, configs, providers;
var init_registry = __esm({
  "server/services/files/registry.ts"() {
    "use strict";
    init_logger();
    init_base();
    init_config();
    init_local();
    init_replit();
    init_s3();
    SERVICE2 = "filesystems";
    configs = null;
    providers = /* @__PURE__ */ new Map();
  }
});

// server/services/files/index.ts
function sanitizeFileName(fileName) {
  const base = fileName.split(/[/\\]/).pop() || "file";
  return base.replace(/[^\w.\-]+/g, "_").slice(0, 200) || "file";
}
var fileSystemService;
var init_files = __esm({
  "server/services/files/index.ts"() {
    init_base();
    init_registry();
    init_base();
    init_registry();
    fileSystemService = {
      /** Upload bytes to a filesystem. Returns the storage path used. */
      async upload(options) {
        const provider = getFileSystemProvider(options.fileSystemId);
        const storagePath = options.customPath?.replace(/^\/+/, "") || `${Date.now()}-${sanitizeFileName(options.fileName)}`;
        await provider.write(storagePath, options.fileContent, { mimeType: options.mimeType });
        return { storagePath, size: options.fileContent.length };
      },
      async download(fileSystemId, storagePath) {
        return getFileSystemProvider(fileSystemId).read(storagePath);
      },
      async remove(fileSystemId, storagePath) {
        await getFileSystemProvider(fileSystemId).delete(storagePath);
      },
      async stat(fileSystemId, storagePath) {
        return getFileSystemProvider(fileSystemId).stat(storagePath);
      },
      /**
       * Cursor-paged raw listing of a filesystem's objects. Throws
       * FileSystemOperationError when the provider does not support listing
       * (replit) or is inaccessible.
       */
      async list(fileSystemId, opts) {
        return getFileSystemProvider(fileSystemId).list(opts);
      },
      /** Whether the filesystem's provider supports mkdir/rmdir. */
      supportsDirectories(fileSystemId) {
        return getFileSystemProvider(fileSystemId).supportsDirectories === true;
      },
      /** Create an empty directory. Throws when the provider lacks support. */
      async mkdir(fileSystemId, path3) {
        const provider = getFileSystemProvider(fileSystemId);
        if (!provider.supportsDirectories || !provider.mkdir) {
          throw new FileSystemOperationError(
            "This filesystem's provider does not support directories.",
            fileSystemId
          );
        }
        await provider.mkdir(path3);
      },
      /** Remove an EMPTY directory. Throws DirectoryNotEmptyError otherwise. */
      async rmdir(fileSystemId, path3) {
        const provider = getFileSystemProvider(fileSystemId);
        if (!provider.supportsDirectories || !provider.rmdir) {
          throw new FileSystemOperationError(
            "This filesystem's provider does not support directories.",
            fileSystemId
          );
        }
        await provider.rmdir(path3);
      },
      /** Whether the filesystem's provider supports rename/move. */
      supportsRename(fileSystemId) {
        return getFileSystemProvider(fileSystemId).supportsRename === true;
      },
      /** Rename/move a single object. Throws DestinationExistsError on conflict. */
      async rename(fileSystemId, fromPath, toPath) {
        const provider = getFileSystemProvider(fileSystemId);
        if (!provider.supportsRename || !provider.rename) {
          throw new FileSystemOperationError(
            "This filesystem's provider does not support renaming.",
            fileSystemId
          );
        }
        await provider.rename(fromPath, toPath);
      },
      /** Rename/move a directory recursively. Throws DestinationExistsError on conflict. */
      async renameDirectory(fileSystemId, fromPath, toPath) {
        const provider = getFileSystemProvider(fileSystemId);
        if (!provider.supportsRename || !provider.renameDirectory) {
          throw new FileSystemOperationError(
            "This filesystem's provider does not support renaming directories.",
            fileSystemId
          );
        }
        await provider.renameDirectory(fromPath, toPath);
      },
      /**
       * A time-limited direct URL when the provider supports one; null for
       * providers (local) that must be streamed through the app.
       */
      async getSignedUrl(fileSystemId, storagePath, expiresInSeconds) {
        return getFileSystemProvider(fileSystemId).getSignedUrl(storagePath, expiresInSeconds);
      },
      /** Whether a filesystem is declared public in the environment config. */
      isPublic(fileSystemId) {
        return getFileSystemConfig(fileSystemId).access === "public";
      }
    };
  }
});

export {
  FileSystemNotConfiguredError,
  FileSystemOperationError,
  DirectoryNotEmptyError,
  DestinationExistsError,
  FilePathTraversalError,
  init_base,
  LocalFileSystemProvider,
  init_local,
  ObjectStorageNotConfiguredError,
  ObjectStorageConnectionError,
  init_objectStorage,
  initFileSystems,
  isFileSystemConfigured,
  getFileSystemConfig,
  listFileSystemConfigs,
  getFileSystemProvider,
  init_registry,
  fileSystemService,
  init_files
};
