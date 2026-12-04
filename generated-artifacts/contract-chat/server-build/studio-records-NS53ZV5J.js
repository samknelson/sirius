import {
  CONTACT_ROOT_NAME,
  init_contact
} from "./chunk-FPFN6DY3.js";
import "./chunk-PN5JONX5.js";
import "./chunk-HVS4O6WW.js";
import "./chunk-ZCCRDS4B.js";
import "./chunk-AEREPK3C.js";
import "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import "./chunk-BZPZVCX3.js";
import "./chunk-FG6VY5O7.js";
import "./chunk-HN6H6RFX.js";
import "./chunk-75MDI2AZ.js";
import "./chunk-5NW7UXUA.js";
import "./chunk-VFJF2TO2.js";
import "./chunk-LTVTB7BY.js";
import "./chunk-7WLAAWRF.js";
import "./chunk-MGMNK4CV.js";
import "./chunk-3FHWSXAG.js";
import "./chunk-467LYBH2.js";
import {
  eventBus,
  init_event_bus,
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import "./chunk-3S4U5QUF.js";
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

// server/plugins/event-notifier/studio-records.ts
init_event_bus();
init_logger();
init_contact();
var NOTIFIER_STUDIO_SEED_LIMIT = 5;
async function buildNotifierStudioRecords(plugin, configData) {
  const recordsByRoot = {};
  const emptyRecordsNotes = {};
  const roots = plugin.tokenTemplates?.roots ?? [];
  if (roots.length === 0) return { recordsByRoot, emptyRecordsNotes };
  const remembered = plugin.subscribedEvents.flatMap((eventType) => eventBus.getRecentEmits(eventType)).sort((a, b) => b.emittedAt.getTime() - a.emittedAt.getTime());
  const replayable = remembered.filter((entry) => !entry.payloadTruncated);
  const replayed = await eligibleEvents(plugin, replayable, configData);
  const sharedNote = remembered.length === 0 ? "Nothing has fired this notifier since the app last started, so there is nothing real to preview against yet. Make the kind of change it watches for, then reopen this editor." : replayable.length === 0 ? `The last ${remembered.length} of these events carried payloads too large to keep, so their records cannot be offered here.` : replayed.length === 0 ? `None of the last ${replayable.length} events this notifier saw match these settings, so it would not have sent anything about them.` : void 0;
  for (const root of roots) {
    if (root.scope === "recipient") {
      recordsByRoot[root.name] = [];
      emptyRecordsNotes[root.name] = "This context is specific to a delivered recipient. Preview uses fictional examples; no access links are issued.";
      continue;
    }
    const records = sharedNote ? [] : await replayRoot(root, replayed, plugin.id);
    recordsByRoot[root.name] = records;
    if (records.length === 0) {
      emptyRecordsNotes[root.name] = sharedNote ?? `None of the last ${replayed.length} matching events carried a ${root.label.toLowerCase()} record.`;
    }
  }
  if (plugin.getRecipients) {
    const contacts = sharedNote ? [] : await replayRecipients(plugin, replayed, configData);
    recordsByRoot[CONTACT_ROOT_NAME] = contacts;
    if (contacts.length === 0) {
      emptyRecordsNotes[CONTACT_ROOT_NAME] = sharedNote ?? `The last ${replayed.length} matching events resolved no recipients.`;
    }
  }
  return { recordsByRoot, emptyRecordsNotes };
}
async function eligibleEvents(plugin, replayable, configData) {
  const eligible = [];
  const take = (entry) => {
    eligible.push({
      entry,
      occurrenceId: `${entry.eventType}#${entry.emittedAt.getTime()}#${eligible.length}`
    });
  };
  if (!plugin.shouldDispatch) {
    for (const entry of replayable.slice(0, NOTIFIER_STUDIO_SEED_LIMIT)) take(entry);
    return eligible;
  }
  for (const entry of replayable) {
    if (eligible.length >= NOTIFIER_STUDIO_SEED_LIMIT) break;
    try {
      const ok = await plugin.shouldDispatch(
        { event: entry.eventType, payload: entry.payload },
        configData
      );
      if (ok) take(entry);
    } catch (error) {
      logger.debug("Notifier studio replay could not gate an event", {
        service: "event-notifier",
        pluginId: plugin.id,
        event: entry.eventType,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return eligible;
}
async function replayRoot(root, replayed, pluginId) {
  const byId = /* @__PURE__ */ new Map();
  for (const { entry, occurrenceId } of replayed) {
    const ctx = {
      event: entry.eventType,
      payload: entry.payload,
      preview: true
    };
    let id;
    try {
      const entity = await root.build(ctx);
      const raw = entity?.row?.id;
      id = typeof raw === "string" && raw ? raw : void 0;
    } catch (error) {
      logger.debug("Notifier studio replay could not rebuild a record", {
        service: "event-notifier",
        pluginId,
        root: root.name,
        event: entry.eventType,
        error: error instanceof Error ? error.message : String(error)
      });
      continue;
    }
    if (!id) continue;
    const seen = byId.get(id);
    if (seen) {
      seen.occurrenceIds?.push(occurrenceId);
      continue;
    }
    byId.set(id, {
      id,
      hint: describeAge(entry.emittedAt),
      occurrenceIds: [occurrenceId]
    });
  }
  return [...byId.values()];
}
async function replayRecipients(plugin, replayed, configData) {
  const byId = /* @__PURE__ */ new Map();
  for (const { entry, occurrenceId } of replayed) {
    const ctx = {
      event: entry.eventType,
      payload: entry.payload,
      preview: true
    };
    try {
      const recipients = await plugin.getRecipients?.(ctx, configData) ?? [];
      for (const recipient of recipients) {
        if (!recipient.contactId) continue;
        const seen = byId.get(recipient.contactId);
        if (seen) {
          seen.occurrenceIds?.push(occurrenceId);
          continue;
        }
        byId.set(recipient.contactId, {
          id: recipient.contactId,
          hint: describeAge(entry.emittedAt),
          occurrenceIds: [occurrenceId]
        });
        if (byId.size >= NOTIFIER_STUDIO_SEED_LIMIT) return [...byId.values()];
      }
    } catch (error) {
      logger.debug("Notifier studio replay could not resolve recipients", {
        service: "event-notifier",
        pluginId: plugin.id,
        event: entry.eventType,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return [...byId.values()];
}
function describeAge(at) {
  const seconds = Math.max(0, Math.round((Date.now() - at.getTime()) / 1e3));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
export {
  NOTIFIER_STUDIO_SEED_LIMIT,
  buildNotifierStudioRecords
};
