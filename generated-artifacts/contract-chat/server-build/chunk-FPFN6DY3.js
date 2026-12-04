import {
  init_types,
  memo,
  tokenEntityOf
} from "./chunk-PN5JONX5.js";
import {
  init_registry,
  registerTokenPlugin
} from "./chunk-HVS4O6WW.js";
import {
  contacts,
  init_schema11 as init_schema
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/plugins/contact.ts
async function loadContactEntity(ctx, contactId) {
  const row = await memo(ctx, `contact-row:${contactId}`, async () => {
    return await ctx.storage.bulkTokens.getContactRow(contactId) ?? null;
  });
  if (!row) return null;
  return { kind: "contact", row, table: contacts };
}
var CONTACT_SAMPLE_SETS, CONTACT_ROOT_NAME;
var init_contact = __esm({
  "server/plugins/tokens/plugins/contact.ts"() {
    "use strict";
    init_schema();
    init_registry();
    init_types();
    CONTACT_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          display_name: "Zorb Quixnar",
          given: "Zorb",
          middle: "Vel",
          family: "Quixnar",
          title: "Cmdr.",
          generational: "IV",
          credentials: "P.Eng.",
          email: "zorb.quixnar@example.invalid",
          birth_date: "04/17/2151",
          gender: "Nonbinary"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          display_name: "Ada Lovelace",
          given: "Ada",
          middle: "Augusta",
          family: "Lovelace",
          title: "Ms.",
          generational: "Jr.",
          credentials: "F.R.S.",
          email: "ada.lovelace@example.invalid",
          birth_date: "12/10/1815",
          gender: "Female"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          display_name: "Odysseus Ithaka",
          given: "Odysseus",
          middle: "Laertiades",
          family: "Ithaka",
          title: "Capt.",
          generational: "Sr.",
          credentials: "H.M.",
          email: "odysseus.ithaka@example.invalid",
          birth_date: "03/02/1184",
          gender: "Male"
        }
      }
    ];
    CONTACT_ROOT_NAME = "contact";
    registerTokenPlugin({
      metadata: {
        id: "token.contact",
        name: "Contact",
        description: "The recipient's contact record",
        segmentName: CONTACT_ROOT_NAME,
        inputTypes: ["root"],
        outputType: "contact",
        entityTable: contacts,
        defaultLeaf: "display_name",
        recipientRooted: true,
        sampleSets: CONTACT_SAMPLE_SETS,
        // Previewing against a real person is a read of that person's
        // contact record, so it runs the contact's own entity view policy —
        // per record, exactly as opening the contact elsewhere does.
        previewEntity: {
          gate: { scope: "record", policy: "contact.view" },
          async load(storage, id) {
            const row = await storage.bulkTokens.getContactRow(id);
            if (!row) return null;
            return {
              entity: { kind: "contact", row, table: contacts },
              label: typeof row.displayName === "string" && row.displayName || `Contact ${id.slice(0, 8)}`
            };
          }
        }
      },
      async resolve(_entity, _args, ctx) {
        const seeded = ctx.roots.contact;
        if (seeded) return seeded;
        if (!ctx.contactId) return null;
        return loadContactEntity(ctx, ctx.contactId);
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.worker.contact",
        name: "Worker contact",
        description: "The contact record behind a worker",
        segmentName: "contact",
        inputTypes: ["worker"],
        outputType: "contact",
        entityTable: contacts,
        hiddenFromPicker: true,
        defaultLeaf: "display_name"
      },
      async resolve(entity, _args, ctx) {
        const w = tokenEntityOf(entity, "worker");
        const contactId = w?.row.contactId;
        if (typeof contactId !== "string") return null;
        return loadContactEntity(ctx, contactId);
      }
    });
  }
});

export {
  loadContactEntity,
  CONTACT_ROOT_NAME,
  init_contact
};
