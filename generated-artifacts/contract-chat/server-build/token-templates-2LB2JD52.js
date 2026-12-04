import {
  init_shape,
  shapeRenderedValue
} from "./chunk-HOO2WCLB.js";
import "./chunk-HB67I5JM.js";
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
import {
  MEDIUM_FIELDS,
  applyFieldEligibility,
  authoredFieldValue,
  deriveEmailPlainText,
  isSafeRelativePath,
  tokenCleanerFor
} from "./chunk-YNIAVKDD.js";
import "./chunk-Z2MP52HR.js";
import "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import "./chunk-R4ZCV5SP.js";

// server/plugins/event-notifier/token-templates.ts
init_logger();
init_shape();
init_shape();
var SERVICE = "event-notifier-token-templates";
function customTemplatesOf(configData) {
  const data = configData && typeof configData === "object" ? configData : {};
  const t = data.templates;
  if (!t || typeof t !== "object") return {};
  const out = {};
  for (const [channel, val] of Object.entries(t)) {
    if (val && typeof val === "object") out[channel] = val;
  }
  return out;
}
function pick(custom, fallback) {
  return typeof custom === "string" && custom.trim() !== "" ? custom : fallback ?? "";
}
function resolveTemplates(plugin, configData, variant) {
  const defaults = defaultTemplatesFor(plugin, configData, variant);
  const stored = customTemplatesOf(configData);
  const custom = Object.fromEntries(
    ["email", "sms", "inapp"].map((channel) => [
      channel,
      stored[variant ? `${variant}_${channel}` : channel]
    ])
  );
  return {
    email: defaults.email && {
      subject: pick(custom.email?.subject, defaults.email.subject),
      bodyHtml: pick(custom.email?.bodyHtml, defaults.email.bodyHtml)
    },
    sms: defaults.sms && {
      body: pick(custom.sms?.body, defaults.sms.body)
    },
    inapp: defaults.inapp && {
      title: pick(custom.inapp?.title, defaults.inapp.title),
      body: pick(custom.inapp?.body, defaults.inapp.body),
      linkUrl: pick(custom.inapp?.linkUrl, defaults.inapp.linkUrl),
      linkLabel: pick(custom.inapp?.linkLabel, defaults.inapp.linkLabel)
    }
  };
}
function defaultTemplatesFor(plugin, configData, variant) {
  if (!variant) return plugin.tokenTemplates.defaultTemplates(configData);
  const alternative = plugin.tokenTemplates?.variants?.[variant];
  if (!alternative) throw new Error(`Unknown notifier template variant: ${variant}`);
  return alternative.defaultTemplates(configData);
}
async function buildRecipientTemplateContext(plugin, ctx, recipient, configData, base) {
  const roots = plugin.tokenTemplates.roots.filter((root) => root.scope === "recipient");
  const scoped = [];
  for (const root of roots) {
    const entity = await root.build(ctx, recipient);
    if (!entity && !root.optional) return null;
    if (entity) scoped.push({ name: root.name, entity });
  }
  const variant = plugin.tokenTemplates.selectVariant?.(ctx, recipient);
  return {
    seeds: roots.length ? [...base.seeds, ...scoped] : base.seeds,
    templates: variant ? resolveTemplates(plugin, configData, variant) : base.templates,
    cache: roots.length || variant ? /* @__PURE__ */ new Map() : base.cache
  };
}
var NOT_COMPOSED = { content: null, blankRequired: [] };
async function composeFromTemplates(plugin, medium, recipient, seeds, templates, cache) {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const { renderTokens, createTokenEvalContext } = await import("./tokens-ADNHQDQD.js");
  const render = async (template, clean) => {
    if (!template) return "";
    const ctx = createTokenEvalContext(storage, recipient.contactId, {
      cache,
      seeds
    });
    const result = await renderTokens(template, ctx, {
      strictUnknown: true,
      clean: clean ?? void 0
    });
    if (result.unknownTokens.length > 0) {
      logger.warn("Event-notifier template contained invalid tokens", {
        service: SERVICE,
        pluginId: plugin.id,
        medium,
        unknownTokens: result.unknownTokens
      });
    }
    return result.output;
  };
  const channelTemplates = templates[medium];
  const specs = MEDIUM_FIELDS[medium];
  if (!channelTemplates || !specs) return NOT_COMPOSED;
  const shaped = {};
  for (const spec of specs) {
    const template = authoredFieldValue(spec, channelTemplates[spec.key]);
    if (template === void 0) continue;
    const rendered = await render(template, tokenCleanerFor(spec));
    shaped[spec.key] = shapeRenderedValue(spec, rendered);
    if (spec.safety === "relative-url" && rendered.trim() && !shaped[spec.key]) {
      logger.warn("Event-notifier in-app link was not a safe relative path; dropped", {
        service: SERVICE,
        pluginId: plugin.id,
        linkUrl: rendered.trim()
      });
    }
  }
  const { values, deliverable, blankRequired } = applyFieldEligibility(specs, shaped);
  if (!deliverable) return { content: null, blankRequired };
  if (medium === "email") {
    return {
      content: {
        subject: values.subject,
        bodyHtml: values.bodyHtml ?? "",
        // The plain-text part is made from the delivered HTML, never
        // authored, so both parts of the email say the same thing.
        bodyText: deriveEmailPlainText(values.bodyHtml ?? "")
      },
      blankRequired: []
    };
  }
  if (medium === "sms") return { content: { body: values.body }, blankRequired: [] };
  if (medium === "inapp") {
    return {
      content: {
        title: values.title,
        body: values.body,
        linkUrl: values.linkUrl || void 0,
        linkLabel: values.linkLabel || void 0
      },
      blankRequired: []
    };
  }
  return NOT_COMPOSED;
}
export {
  buildRecipientTemplateContext,
  composeFromTemplates,
  defaultTemplatesFor,
  isSafeRelativePath,
  resolveTemplates
};
