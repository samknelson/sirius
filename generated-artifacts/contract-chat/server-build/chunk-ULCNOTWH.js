import {
  init_token_contexts,
  notifierTokenContextId
} from "./chunk-PJKFXXE2.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/event-notifier/template-schema.ts
function hideUnsupportedTemplateChannels(configSchema, supportedMedia) {
  if (!configSchema) return configSchema;
  const props = configSchema.properties;
  const templates = props?.templates;
  const groups = templates?.properties;
  if (!groups) return configSchema;
  const toHide = Object.entries(groups).filter(
    ([, group]) => group["x-widget"] === "notifier-channel-templates" && typeof group["x-token-channel"] === "string" && !supportedMedia.includes(group["x-token-channel"])
  );
  if (toHide.length === 0) return configSchema;
  const newGroups = { ...groups };
  for (const [key, group] of toHide) {
    newGroups[key] = {
      ...group,
      "x-token-hidden": true
    };
  }
  return {
    ...configSchema,
    properties: {
      ...props,
      templates: { ...templates, properties: newGroups }
    }
  };
}
function stampNotifierTemplateIds(configSchema, pluginId) {
  const props = configSchema?.properties;
  const groups = props?.templates?.properties;
  if (!groups) return 0;
  let stamped = 0;
  for (const group of Object.values(groups)) {
    if (group["x-widget"] !== "notifier-channel-templates") continue;
    group["x-token-plugin-id"] = pluginId;
    group["x-token-context-id"] = notifierTokenContextId(pluginId);
    stamped++;
  }
  return stamped;
}
function templateField(title, defaultPath, mode = "line", opts) {
  const field = {
    type: "string",
    title,
    "x-token-template-mode": mode,
    "x-token-default-path": defaultPath
  };
  if (opts?.optional) {
    field["x-token-optional"] = true;
  }
  return field;
}
function channelGroup(channel, title, properties) {
  return {
    type: "object",
    title,
    "x-widget": "notifier-channel-templates",
    "x-token-channel": channel,
    properties
  };
}
function templatesSchemaBlock(opts) {
  const examples = opts?.exampleTokens ?? [];
  const block = {
    type: "object",
    title: "Message templates",
    properties: {
      email: channelGroup(
        "email",
        "Email",
        {
          subject: templateField("Subject", "email.subject"),
          bodyHtml: templateField("Body (HTML)", "email.bodyHtml", "html")
        }
      ),
      sms: channelGroup(
        "sms",
        "SMS",
        {
          body: templateField("Message", "sms.body", "multiline")
        }
      ),
      inapp: channelGroup(
        "inapp",
        "In-app",
        {
          title: templateField("Title", "inapp.title"),
          body: templateField("Body", "inapp.body", "multiline"),
          linkUrl: templateField("Link URL (relative)", "inapp.linkUrl"),
          // Declared so a Studio edit isn't stripped by the form
          // library on save; hidden unless the notifier declares one.
          linkLabel: templateField("Link label", "inapp.linkLabel", "line", {
            optional: true
          })
        }
      )
    }
  };
  const groups = block.properties;
  for (const variant of opts?.variants ?? []) {
    for (const channel of variant.channels) {
      groups[`${variant.id}_${channel}`] = {
        ...groups[channel],
        title: `${variant.label} \u2014 ${groups[channel].title}`,
        "x-token-variant": variant.id
      };
    }
  }
  if (examples.length > 0) {
    block.description = `Leave a field untouched to keep the notifier's default. Example tokens: ${examples.join(
      " "
    )}`;
  }
  return block;
}
var init_template_schema = __esm({
  "server/plugins/event-notifier/template-schema.ts"() {
    init_token_contexts();
  }
});

export {
  hideUnsupportedTemplateChannels,
  stampNotifierTemplateIds,
  templatesSchemaBlock,
  init_template_schema
};
