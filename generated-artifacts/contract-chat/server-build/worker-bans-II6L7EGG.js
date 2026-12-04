import {
  DISPATCH_BAN_TYPE_SIRIUS_ID,
  LEGACY_DISPATCH_TYPE,
  banGloballyDenies,
  init_service,
  isBanCurrentlyActive,
  isBanned,
  resolveBanType
} from "./chunk-7EGS57M4.js";
import {
  BANNABLE_ACTIONS,
  getBannableActionName,
  init_actions,
  init_registry,
  registerWorkerBanPlugin,
  workerBanPluginRegistry
} from "./chunk-52YWXN6X.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import "./chunk-PQGL4OB5.js";
import "./chunk-ZCCRDS4B.js";
import "./chunk-AEREPK3C.js";
import "./chunk-OG3LKGEB.js";
import "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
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
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import "./chunk-3S4U5QUF.js";
import "./chunk-HVPAGSF3.js";
import {
  db,
  init_db
} from "./chunk-7LNVDT3B.js";
import "./chunk-2UOXFU6C.js";
import "./chunk-CGUPOOHA.js";
import "./chunk-LZMCWIKB.js";
import "./chunk-SXDM5BWQ.js";
import {
  init_schema11 as init_schema,
  optionsWorkerBanType,
  workerBans
} from "./chunk-FJFQW5GF.js";
import "./chunk-YNIAVKDD.js";
import "./chunk-Z2MP52HR.js";
import "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import "./chunk-R4ZCV5SP.js";

// server/plugins/worker-bans/index.ts
init_logger();
init_core();
init_registry();
init_registry();
init_actions();
init_service();

// server/storage/worker-ban-seed.ts
init_schema();
init_db();
init_logger();
init_service();
import { eq } from "drizzle-orm";
async function seedWorkerBanTypes() {
  const [existing] = await db.select().from(optionsWorkerBanType).where(eq(optionsWorkerBanType.siriusId, DISPATCH_BAN_TYPE_SIRIUS_ID));
  let dispatchTypeId = existing?.id;
  if (!dispatchTypeId) {
    const [created] = await db.insert(optionsWorkerBanType).values({
      name: "Dispatch",
      description: "Bans the worker from accepting any dispatch job.",
      siriusId: DISPATCH_BAN_TYPE_SIRIUS_ID,
      data: { pluginIds: ["all-dispatch"] }
    }).onConflictDoNothing({ target: optionsWorkerBanType.siriusId }).returning();
    if (created) {
      dispatchTypeId = created.id;
      logger.info("Seeded default Dispatch worker ban type", {
        service: "worker-ban-seed",
        id: created.id
      });
    } else {
      const [row] = await db.select().from(optionsWorkerBanType).where(eq(optionsWorkerBanType.siriusId, DISPATCH_BAN_TYPE_SIRIUS_ID));
      dispatchTypeId = row?.id;
    }
  }
  if (!dispatchTypeId) {
    logger.error("Could not resolve Dispatch worker ban type row; legacy bans not migrated", {
      service: "worker-ban-seed"
    });
    return;
  }
  const result = await db.update(workerBans).set({ type: dispatchTypeId }).where(eq(workerBans.type, LEGACY_DISPATCH_TYPE));
  const migrated = result.rowCount ?? 0;
  if (migrated > 0) {
    logger.info(`Migrated ${migrated} legacy dispatch worker bans to the Dispatch ban type`, {
      service: "worker-ban-seed",
      dispatchTypeId
    });
  }
}

// server/plugins/worker-bans/plugins/all-dispatch.ts
init_registry();
registerWorkerBanPlugin({
  id: "all-dispatch",
  name: "All Dispatch",
  description: "Bans the worker from accepting any dispatch job.",
  requiredComponent: "dispatch",
  actions: ["dispatch.accept"]
});

// server/plugins/worker-bans/plugins/facility.ts
init_registry();
registerWorkerBanPlugin({
  id: "facility",
  name: "Facility",
  description: "Bans the worker from accepting dispatch jobs at a specific facility.",
  requiredComponent: "dispatch",
  actions: ["dispatch.accept"],
  argumentSchema: {
    type: "object",
    properties: {
      facilityId: {
        type: "string",
        title: "Facility",
        "x-options-resource": "facility"
      }
    },
    required: ["facilityId"]
  },
  matches(ban, _action, context) {
    const banFacility = ban.data?.facilityId;
    if (!banFacility) return false;
    return context.facilityId != null && context.facilityId === banFacility;
  }
});

// server/plugins/worker-bans/plugins/dispatch-job-type.ts
init_registry();
registerWorkerBanPlugin({
  id: "dispatch-job-type",
  name: "Dispatch Job Type",
  description: "Bans the worker from accepting dispatch jobs of a specific job type.",
  requiredComponent: "dispatch",
  actions: ["dispatch.accept"],
  argumentSchema: {
    type: "object",
    properties: {
      jobTypeId: {
        type: "string",
        title: "Job Type",
        "x-options-resource": "dispatch-job-type"
      }
    },
    required: ["jobTypeId"]
  },
  matches(ban, _action, context) {
    const banJobType = ban.data?.jobTypeId;
    if (!banJobType) return false;
    return context.jobTypeId != null && context.jobTypeId === banJobType;
  }
});

// server/plugins/worker-bans/plugins/eba.ts
init_registry();
registerWorkerBanPlugin({
  id: "eba",
  name: "Employed but Available",
  description: "Bans the worker from being listed as Employed but Available.",
  requiredComponent: "dispatch.eba",
  actions: ["dispatch.eba"]
});

// server/plugins/worker-bans/index.ts
var kindRegistered = false;
function initializeWorkerBanSystem() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "worker-ban",
    registry: workerBanPluginRegistry,
    label: "Worker Bans",
    description: "Ban behaviors that worker ban types can apply (what a ban prohibits and its arguments).",
    // No requiredPolicy: the worker bans page (viewable by users with
    // worker.view on the worker) needs plugin names/schemas to render.
    // Per-plugin component gating still applies via listVisibleTo.
    requiredComponent: "dispatch"
  });
  kindRegistered = true;
  logger.info("Worker-ban plugin system initialized", {
    service: "worker-ban-plugins",
    plugins: workerBanPluginRegistry.listIds()
  });
}
export {
  BANNABLE_ACTIONS,
  DISPATCH_BAN_TYPE_SIRIUS_ID,
  LEGACY_DISPATCH_TYPE,
  banGloballyDenies,
  getBannableActionName,
  initializeWorkerBanSystem,
  isBanCurrentlyActive,
  isBanned,
  registerWorkerBanPlugin,
  resolveBanType,
  seedWorkerBanTypes,
  workerBanPluginRegistry
};
