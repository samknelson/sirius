import {
  TOKEN_PATTERN,
  init_tokens,
  parseTokenChain
} from "./chunk-YZ7A4MSR.js";
import {
  init_request_context,
  withFrameworkWrite
} from "./chunk-7WLAAWRF.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import "./chunk-HVPAGSF3.js";
import "./chunk-7LNVDT3B.js";
import "./chunk-2UOXFU6C.js";
import "./chunk-CGUPOOHA.js";
import "./chunk-LZMCWIKB.js";
import "./chunk-SXDM5BWQ.js";
import "./chunk-FJFQW5GF.js";
import "./chunk-YNIAVKDD.js";
import "./chunk-Z2MP52HR.js";
import "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import "./chunk-R4ZCV5SP.js";

// server/plugins/event-notifier/template-token-migrations.ts
init_tokens();
init_logger();
init_request_context();
var SERVICE = "event-notifier-plugins";
function withArg(segment, name, value) {
  return { name: segment.name, args: { ...segment.args, [name]: value } };
}
var REWRITES = [
  {
    pluginId: "grievance-status-notifier",
    rewriteChain(segments) {
      const [root, next, ...rest] = segments;
      if (root.name !== "grievance_status") return null;
      if (next?.name === "grievance") {
        return [{ name: "grievance", args: next.args }, ...rest];
      }
      if (next?.name === "field") {
        const field = next.args.name;
        if (field === "grievance_title") {
          return [
            { name: "grievance", args: root.args },
            withArg(next, "name", "display_title"),
            ...rest
          ];
        }
        if (field === "status_name") {
          return [
            { name: "grievance_status_history", args: root.args },
            withArg(next, "name", "status_id"),
            ...rest
          ];
        }
      }
      return [
        { name: "grievance_status_history", args: root.args },
        ...next ? [next] : [],
        ...rest
      ];
    }
  },
  {
    pluginId: "grievance-settlement",
    rewriteChain(segments) {
      const [root, next, ...rest] = segments;
      if (root.name !== "grievance_settlement") return null;
      if (next?.name === "grievance") {
        return [{ name: "grievance", args: next.args }, ...rest];
      }
      if (next?.name === "field" && next.args.name === "grievance_title") {
        return [
          { name: "grievance", args: root.args },
          withArg(next, "name", "display_title"),
          ...rest
        ];
      }
      return null;
    }
  },
  {
    pluginId: "dispatch-status-notifier",
    rewriteChain(segments) {
      const [root, ...rest] = segments;
      if (root.name !== "dispatch") return null;
      return [{ name: "dispatch_worker_status", args: root.args }, ...rest];
    }
  },
  {
    pluginId: "dispatch-fore-notifier",
    rewriteChain(segments) {
      const [root, next, ...rest] = segments;
      if (root.name !== "dispatch_fore") return null;
      if (next?.name === "dispatch_job") {
        return [{ name: "dispatch_job", args: next.args }, ...rest];
      }
      if (next?.name === "field") {
        const field = next.args.name;
        if (field === "job_title") {
          return [
            { name: "dispatch_job", args: root.args },
            withArg(next, "name", "title"),
            ...rest
          ];
        }
        if (field === "employer_name") {
          return [
            { name: "dispatch_job", args: root.args },
            withArg(next, "name", "employer_id"),
            ...rest
          ];
        }
      }
      return null;
    }
  }
];
function serializeChain(segments) {
  return segments.map((segment) => {
    const args = Object.entries(segment.args);
    if (args.length === 0) return segment.name;
    const rendered = args.map(([k, v]) => `${k}="${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(", ");
    return `${segment.name}(${rendered})`;
  }).join(".");
}
function rewriteTemplateTokens(template, rewrite) {
  return template.replace(TOKEN_PATTERN, (whole, expr) => {
    const parsed = parseTokenChain(expr);
    if (!parsed.ok) return whole;
    const next = rewrite.rewriteChain(parsed.segments);
    if (!next) return whole;
    return `{{${serializeChain(next)}}}`;
  });
}
function rewriteConfigData(data, rewrite) {
  if (!data || typeof data !== "object") return null;
  const record = data;
  const templates = record.templates;
  if (!templates || typeof templates !== "object") return null;
  let changed = false;
  const nextTemplates = {};
  for (const [channel, fields] of Object.entries(
    templates
  )) {
    if (!fields || typeof fields !== "object") {
      nextTemplates[channel] = fields;
      continue;
    }
    const nextFields = {};
    for (const [field, value] of Object.entries(
      fields
    )) {
      if (typeof value !== "string") {
        nextFields[field] = value;
        continue;
      }
      const rewritten = rewriteTemplateTokens(value, rewrite);
      if (rewritten !== value) changed = true;
      nextFields[field] = rewritten;
    }
    nextTemplates[channel] = nextFields;
  }
  if (!changed) return null;
  return { ...record, templates: nextTemplates };
}
async function migrateNotifierTemplateTokens() {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  for (const rewrite of REWRITES) {
    let configs;
    try {
      configs = await storage.pluginConfigs.getByKindAndPlugin(
        "event-notifier",
        rewrite.pluginId
      );
    } catch (error) {
      logger.error("Could not load configs to migrate template tokens", {
        service: SERVICE,
        pluginId: rewrite.pluginId,
        error: error instanceof Error ? error.message : String(error)
      });
      continue;
    }
    for (const cfg of configs) {
      const next = rewriteConfigData(cfg.data, rewrite);
      if (!next) continue;
      try {
        await withFrameworkWrite(
          () => storage.pluginConfigs.update(cfg.id, { data: next })
        );
        logger.info("Migrated custom template tokens to the current roots", {
          service: SERVICE,
          pluginId: rewrite.pluginId,
          configId: cfg.id
        });
      } catch (error) {
        logger.error("Failed to migrate custom template tokens", {
          service: SERVICE,
          pluginId: rewrite.pluginId,
          configId: cfg.id,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }
}
var NOTIFIER_TEMPLATE_REWRITES = REWRITES;
export {
  NOTIFIER_TEMPLATE_REWRITES,
  migrateNotifierTemplateTokens,
  rewriteTemplateTokens
};
