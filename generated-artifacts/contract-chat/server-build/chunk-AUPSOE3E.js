import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  getEntityFileContext,
  getEntityNoteContext,
  init_registry,
  init_registry2,
  listEntityFileContexts,
  listEntityNoteContexts
} from "./chunk-HN6H6RFX.js";
import {
  init_files,
  isFileSystemConfigured,
  listFileSystemConfigs
} from "./chunk-VFJF2TO2.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/entity-files/config.ts
import { z } from "zod";
async function getEntityFilesContextConfig(contextId) {
  const variable = await storage.variables.getByName(ENTITY_FILES_CONFIG_VARIABLE);
  if (!variable?.value || typeof variable.value !== "object") return void 0;
  const parsed = contextConfigSchema.safeParse(
    variable.value[contextId]
  );
  return parsed.success ? parsed.data : void 0;
}
async function resolveUsableContextConfig(contextId) {
  const config = await getEntityFilesContextConfig(contextId);
  if (!config) {
    return { reason: "File attachments are not configured for this area. An administrator must configure them under Config \u2192 Entity Files." };
  }
  if (!isFileSystemConfigured(config.file_system)) {
    return {
      reason: `The configured filesystem "${config.file_system}" is not defined in the FILESYSTEMS environment configuration.`
    };
  }
  return { config };
}
function expandDirectoryTemplate(directory, entityId) {
  const safe = entityId.replace(/[^\w.\-]+/g, "_");
  const expanded = directory.split(ENTITY_FILES_DIRECTORY_TOKEN).join(safe).replace(/^\/+|\/+$/g, "");
  const leftover = expanded.match(/:[a-z0-9-]+/i);
  if (leftover) {
    throw new Error(
      `Directory template "${directory}" contains unknown token "${leftover[0]}". The only directory token is "${ENTITY_FILES_DIRECTORY_TOKEN}".`
    );
  }
  return expanded;
}
function isExtensionAllowed(fileName, allowed) {
  if (!allowed || allowed.length === 0) return true;
  const match = fileName.match(/\.([^.]+)$/);
  const ext = match ? match[1].toLowerCase() : "";
  return allowed.includes(ext);
}
var ENTITY_FILES_CONFIG_VARIABLE, ENTITY_FILES_DIRECTORY_TOKEN, contextConfigSchema, entityFilesConfigSchema;
var init_config = __esm({
  "server/services/entity-files/config.ts"() {
    "use strict";
    init_storage();
    init_files();
    init_registry();
    ENTITY_FILES_CONFIG_VARIABLE = "entity_files_config";
    ENTITY_FILES_DIRECTORY_TOKEN = ":entity-id";
    contextConfigSchema = z.object({
      file_system: z.string().min(1),
      directory: z.string().min(1).refine((d) => !d.includes(".."), { message: "directory must not contain '..'" }),
      allowed: z.array(
        z.string().min(1).transform((e) => e.replace(/^\./, "").toLowerCase())
      ).optional()
    });
    entityFilesConfigSchema = z.record(z.string(), contextConfigSchema).superRefine((value, ctx) => {
      for (const [contextId, config] of Object.entries(value)) {
        const context = getEntityFileContext(contextId);
        if (!context) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [contextId],
            message: `Unknown entity file context "${contextId}". Known: ${listEntityFileContexts().map((c) => c.id).join(", ") || "(none)"}`
          });
          continue;
        }
        if (!isFileSystemConfigured(config.file_system)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [contextId, "file_system"],
            message: `Unknown filesystem "${config.file_system}". Configured: ${listFileSystemConfigs().map((f) => f.id).join(", ") || "(none)"}`
          });
        }
        const tokensInDirectory = config.directory.match(/:[a-z0-9-]+/gi) ?? [];
        for (const token of tokensInDirectory) {
          if (token !== ENTITY_FILES_DIRECTORY_TOKEN) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [contextId, "directory"],
              message: `Unknown token "${token}". The only directory token is "${ENTITY_FILES_DIRECTORY_TOKEN}".`
            });
          }
        }
      }
    });
  }
});

// server/services/entity-notes/config.ts
import { z as z2 } from "zod";
async function getEntityNotesContextConfig(contextId) {
  const variable = await storage.variables.getByName(ENTITY_NOTES_CONFIG_VARIABLE);
  if (!variable?.value || typeof variable.value !== "object") return void 0;
  const entry = variable.value[contextId];
  const parsed = contextConfigSchema2.safeParse(entry);
  return parsed.success ? parsed.data : void 0;
}
var ENTITY_NOTES_CONFIG_VARIABLE, contextConfigSchema2, entityNotesConfigSchema;
var init_config2 = __esm({
  "server/services/entity-notes/config.ts"() {
    "use strict";
    init_storage();
    init_registry2();
    ENTITY_NOTES_CONFIG_VARIABLE = "entity_notes_config";
    contextConfigSchema2 = z2.object({}).strict();
    entityNotesConfigSchema = z2.record(z2.string(), contextConfigSchema2).superRefine((value, ctx) => {
      for (const contextId of Object.keys(value)) {
        if (!getEntityNoteContext(contextId)) {
          ctx.addIssue({
            code: z2.ZodIssueCode.custom,
            path: [contextId],
            message: `Unknown entity note context "${contextId}". Known: ${listEntityNoteContexts().map((c) => c.id).join(", ") || "(none)"}`
          });
        }
      }
    });
  }
});

export {
  ENTITY_FILES_DIRECTORY_TOKEN,
  entityFilesConfigSchema,
  getEntityFilesContextConfig,
  resolveUsableContextConfig,
  expandDirectoryTemplate,
  isExtensionAllowed,
  init_config,
  entityNotesConfigSchema,
  getEntityNotesContextConfig,
  init_config2
};
