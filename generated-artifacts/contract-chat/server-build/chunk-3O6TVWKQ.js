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
  grievanceSettlements,
  grievanceStatusHistory,
  grievances,
  init_schema8 as init_schema,
  init_settlement_schema
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/plugins/grievance.ts
function composeGrievanceDisplayTitle(grievanceId, info) {
  if (info?.name && info.name.trim()) return info.name;
  if (info?.categoryName) return `${info.categoryName} Grievance`;
  return `Grievance ${grievanceId.slice(0, 8)}`;
}
async function buildGrievanceEntity(storage, grievanceId) {
  const [base, info] = await Promise.all([
    storage.grievances.get(grievanceId),
    storage.grievances.getAssignmentTitleInfo(grievanceId)
  ]);
  if (!base) return null;
  return composeGrievanceEntity(base, info);
}
function composeGrievanceEntity(row, info) {
  const base = row;
  return {
    kind: GRIEVANCE_ENTITY_KIND,
    row: {
      ...base,
      // `name` is denormalised, not a column: a caller holding a raw
      // `grievances` row has the title parts but not the name itself.
      name: info?.name ?? base.name ?? null,
      displayTitle: composeGrievanceDisplayTitle(row.id, info)
    },
    table: grievances
  };
}
async function loadGrievanceEntity(ctx, grievanceId) {
  return memo(
    ctx,
    `grievance-entity:${grievanceId}`,
    () => buildGrievanceEntity(ctx.storage, grievanceId)
  );
}
var GRIEVANCE_ENTITY_KIND, GRIEVANCE_STATUS_HISTORY_ENTITY_KIND, GRIEVANCE_SETTLEMENT_ENTITY_KIND, COMPONENT, GRIEVANCE_SAMPLE_SETS, GRIEVANCE_STATUS_HISTORY_SAMPLE_SETS, GRIEVANCE_SETTLEMENT_SAMPLE_SETS;
var init_grievance = __esm({
  "server/plugins/tokens/plugins/grievance.ts"() {
    init_schema();
    init_settlement_schema();
    init_registry();
    init_types();
    GRIEVANCE_ENTITY_KIND = "grievance";
    GRIEVANCE_STATUS_HISTORY_ENTITY_KIND = "grievance_status_history";
    GRIEVANCE_SETTLEMENT_ENTITY_KIND = "grievance_settlement";
    COMPONENT = "grievance";
    GRIEVANCE_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          // `id` is named so the default templates' record links differ per
          // persona instead of all rendering the same placeholder.
          id: "SAMPLE-GRIEVANCE-001",
          sirius_id: "SAMPLE-G001",
          name: "Mars Colony Safety Violation",
          display_title: "Mars Colony Safety Violation",
          class_description: "Violation of Article 12, Section 4 \u2014 Safe Working Conditions",
          cardinality: "individual"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          id: "SAMPLE-GRIEVANCE-002",
          sirius_id: "SAMPLE-G002",
          name: "Analytical Engine Working Hours",
          display_title: "Analytical Engine Working Hours",
          class_description: "Violation of Article 8, Section 2 \u2014 Hours of Work",
          cardinality: "individual"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          id: "SAMPLE-GRIEVANCE-003",
          sirius_id: "SAMPLE-G003",
          name: "Navigation Duty Assignment",
          display_title: "Navigation Duty Assignment",
          class_description: "Violation of Article 15, Section 1 \u2014 Fair Work Assignment",
          cardinality: "group"
        }
      }
    ];
    GRIEVANCE_STATUS_HISTORY_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          id: "SAMPLE-GRIEVANCE-STATUS-001",
          status_id: "Filed",
          date: "2031-03-04",
          is_current: "Yes"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          id: "SAMPLE-GRIEVANCE-STATUS-002",
          status_id: "Arbitration",
          date: "1843-11-20",
          is_current: "Yes"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          id: "SAMPLE-GRIEVANCE-STATUS-003",
          status_id: "Withdrawn",
          date: "1200-06-15",
          is_current: "Yes"
        }
      }
    ];
    GRIEVANCE_SETTLEMENT_SAMPLE_SETS = [
      {
        id: "martian",
        label: "Martian",
        values: {
          operation: "created",
          description: "Retroactive pay and new safety protocols for Sector 7 haulers",
          amount: "4500.00",
          summary: "Settlement reached: back pay plus safety equipment upgrade"
        }
      },
      {
        id: "historical",
        label: "Historical",
        values: {
          operation: "updated",
          description: "Revised access schedule and back pay for engine room operators",
          amount: "1200.00",
          summary: "Settlement amended: shortened shifts and schedule compensation"
        }
      },
      {
        id: "mythological",
        label: "Mythological",
        values: {
          operation: "deleted",
          description: "Navigation provisions dispute withdrawn after voyage reassignment",
          amount: "750.00",
          summary: "Settlement voided: grievant accepted alternate posting"
        }
      }
    ];
    registerTokenPlugin({
      metadata: {
        id: "token.grievance",
        name: "Grievance",
        description: "Descriptor for the grievance entity kind",
        segmentName: "__grievance",
        inputTypes: [],
        outputType: GRIEVANCE_ENTITY_KIND,
        entityTable: grievances,
        entityFields: ["name", "display_title"],
        // `{{grievance}}` on its own means the grievance's display title —
        // the one thing a template naming a grievance almost always wants.
        // Declared here (the plugin that OWNS the kind), so every way of
        // arriving at a grievance — the notifiers' seeded root, the relation
        // below — ends the same way.
        defaultLeaf: "display_title",
        hiddenFromPicker: true,
        requiredComponent: COMPONENT,
        sampleSets: GRIEVANCE_SAMPLE_SETS,
        // A grievance has its own page, so `{{grievance.path}}` and
        // `{{grievance.url}}` link to it — and the `tab` argument reaches
        // its sub-pages without an author having to remember that the
        // detail route is /grievance/:id and not /grievances/:id.
        entityLocation: {
          tabEntity: "grievance",
          idField: "id",
          defaultTab: "details"
        },
        // Grievance pages have no per-grievance policy: every read is gated
        // `staff` plus the grievance component, with no id passed. Preview
        // enforces exactly that gate.
        previewEntity: {
          gate: { scope: "route", policy: "staff" },
          async load(storage, id) {
            const entity = await buildGrievanceEntity(storage, id);
            if (!entity) return null;
            return { entity, label: String(entity.row.displayTitle) };
          }
        }
      },
      async resolve(entity, _args, ctx) {
        const e = tokenEntityOf(entity, GRIEVANCE_STATUS_HISTORY_ENTITY_KIND) ?? tokenEntityOf(entity, GRIEVANCE_SETTLEMENT_ENTITY_KIND);
        const grievanceId = e?.row.grievanceId;
        if (typeof grievanceId !== "string") return null;
        return loadGrievanceEntity(ctx, grievanceId);
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.grievance_status_history",
        name: "Grievance status entry",
        description: "Descriptor for the grievance status-history entity kind",
        segmentName: "__grievance_status_history",
        inputTypes: [],
        outputType: GRIEVANCE_STATUS_HISTORY_ENTITY_KIND,
        entityTable: grievanceStatusHistory,
        // `{{grievance_status}}` on its own means the status's name — a human
        // naming a status entry says the status ("Filed", "Arbitration"), and
        // the FK column renders the referenced option's name.
        defaultLeaf: "status_id",
        hiddenFromPicker: true,
        requiredComponent: COMPONENT,
        sampleSets: GRIEVANCE_STATUS_HISTORY_SAMPLE_SETS,
        // An entry has no page of its own; the grievance's timeline is where
        // it is listed, and the row can reach that grievance's id. Same
        // declaration as a top-level kind — a sub-entity is just a location
        // whose id comes from a foreign key.
        entityLocation: {
          tabEntity: "grievance",
          idField: "grievanceId",
          defaultTab: "timeline"
        },
        // An entry is read wherever its grievance is read: `staff` plus the
        // grievance component, no per-record policy.
        previewEntity: {
          gate: { scope: "route", policy: "staff" },
          async load(storage, id) {
            const row = await storage.grievanceStatusHistory.getById(id);
            if (!row) return null;
            const info = await storage.grievances.getAssignmentTitleInfo(
              row.grievanceId
            );
            return {
              entity: {
                kind: GRIEVANCE_STATUS_HISTORY_ENTITY_KIND,
                row,
                table: grievanceStatusHistory
              },
              label: composeGrievanceDisplayTitle(row.grievanceId, info)
            };
          }
        }
      },
      async resolve() {
        return null;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.grievance_settlement",
        name: "Grievance settlement",
        description: "Descriptor for the grievance settlement entity kind",
        segmentName: "__grievance_settlement",
        inputTypes: [],
        outputType: GRIEVANCE_SETTLEMENT_ENTITY_KIND,
        entityTable: grievanceSettlements,
        // Derived extras, not columns: the event's operation and the whole
        // legacy per-operation sentence built from it. Nothing about the
        // grievance — that is its own record, reached through the relation
        // below (or the grievance root the settlement notifier seeds).
        entityFields: ["operation", "summary"],
        // `{{settlement}}` on its own means the settlement's description —
        // the phrase a human uses to say WHICH settlement this is (the picker
        // hint shows the same thing). `summary` is a whole sentence about an
        // operation, not a name.
        defaultLeaf: "description",
        hiddenFromPicker: true,
        requiredComponent: "grievance.settlement",
        sampleSets: GRIEVANCE_SETTLEMENT_SAMPLE_SETS,
        // No page of its own: the grievance's settlements tab is where a
        // settlement is listed, reached through the row's grievance FK.
        entityLocation: {
          tabEntity: "grievance",
          idField: "grievanceId",
          defaultTab: "settlements"
        },
        // A settlement is read wherever its grievance is read: `staff` plus
        // the settlement component, no per-record policy.
        previewEntity: {
          gate: { scope: "route", policy: "staff" },
          async load(storage, id) {
            const [{ settlementSummary }, row] = await Promise.all([
              import("./grievance-settlement-notifier-KIMWV7F5.js"),
              storage.grievanceSettlements.getById(id)
            ]);
            if (!row) return null;
            const info = await storage.grievances.getAssignmentTitleInfo(
              row.grievanceId
            );
            const grievanceTitle = composeGrievanceDisplayTitle(
              row.grievanceId,
              info
            );
            return {
              entity: {
                kind: GRIEVANCE_SETTLEMENT_ENTITY_KIND,
                row: {
                  ...row,
                  operation: "created",
                  // The title appears in the LABEL (so an author can tell the
                  // entries apart) and inside the legacy summary sentence, but
                  // never as a field of the settlement itself.
                  summary: settlementSummary("created", grievanceTitle, row.amount)
                },
                table: grievanceSettlements
              },
              label: grievanceTitle
            };
          }
        }
      },
      async resolve() {
        return null;
      }
    });
    registerTokenPlugin({
      metadata: {
        id: "token.grievance_relation.grievance",
        name: "Grievance",
        description: "The grievance this record belongs to",
        segmentName: "grievance",
        inputTypes: [
          GRIEVANCE_STATUS_HISTORY_ENTITY_KIND,
          GRIEVANCE_SETTLEMENT_ENTITY_KIND
        ],
        outputType: GRIEVANCE_ENTITY_KIND,
        entityTable: grievances,
        entityFields: ["name", "display_title"],
        hiddenFromPicker: true,
        requiredComponent: COMPONENT
      },
      async resolve(entity, _args, ctx) {
        const e = tokenEntityOf(entity, GRIEVANCE_STATUS_HISTORY_ENTITY_KIND) ?? tokenEntityOf(entity, GRIEVANCE_SETTLEMENT_ENTITY_KIND);
        const grievanceId = e?.row.grievanceId;
        if (typeof grievanceId !== "string") return null;
        return loadGrievanceEntity(ctx, grievanceId);
      }
    });
  }
});

export {
  GRIEVANCE_ENTITY_KIND,
  GRIEVANCE_STATUS_HISTORY_ENTITY_KIND,
  GRIEVANCE_SETTLEMENT_ENTITY_KIND,
  composeGrievanceDisplayTitle,
  buildGrievanceEntity,
  composeGrievanceEntity,
  loadGrievanceEntity,
  init_grievance
};
