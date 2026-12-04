import {
  init_reload_registry,
  listReloadableSubsystems,
  listRestartOnlySubsystems,
  runReloads
} from "./chunk-WZBTP5PU.js";
import {
  hasRestartBaseline,
  init_env_restart_pending,
  listPendingRestartVariables
} from "./chunk-67C2XCPU.js";
import {
  getContainerFacts
} from "./chunk-QWNFATDL.js";
import {
  init_access_policy_evaluator,
  requireAccess
} from "./chunk-AEREPK3C.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  allowInMaintenanceMode,
  init_maintenance
} from "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import "./chunk-BZPZVCX3.js";
import {
  CONFIGURATION_POLL_INTERVAL_MS,
  configurationCoherency,
  init_configuration_cache_registry,
  init_configuration_coherency
} from "./chunk-FG6VY5O7.js";
import "./chunk-HN6H6RFX.js";
import "./chunk-75MDI2AZ.js";
import "./chunk-5NW7UXUA.js";
import "./chunk-VFJF2TO2.js";
import "./chunk-LTVTB7BY.js";
import {
  getRequestContext,
  init_request_context
} from "./chunk-7WLAAWRF.js";
import "./chunk-MGMNK4CV.js";
import "./chunk-3FHWSXAG.js";
import "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_configuration_revisions,
  requestGlobalConfigurationInvalidation
} from "./chunk-3S4U5QUF.js";
import {
  init_transaction_context,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import "./chunk-7LNVDT3B.js";
import {
  getBootIdentity,
  init_boot_identity
} from "./chunk-I4TRMMGS.js";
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

// server/modules/system/restart.ts
init_access_policy_evaluator();
init_storage();
init_maintenance();
init_request_context();
init_logger();
init_boot_identity();

// server/services/restart-control.ts
init_logger();
var RESTART_EXIT_CODE = 75;
var HTTP_CLOSE_GRACE_MS = 5e3;
var RESTART_CONFIRM_PHRASE = "RESTART";
function buildRestartPrediction(facts) {
  const paragraphs = [];
  paragraphs.push(
    `Pressing Restart shuts this process down cleanly and exits with code ${RESTART_EXIT_CODE}. Nothing inside the application can start it again \u2014 only whatever is supervising the container can do that.`
  );
  if (!facts.isPid1 && !facts.supervisionPid1Downgraded) {
    paragraphs.push(
      `This process is not the container's entry process (it is process ${facts.pid}). Ending it may not end the container, in which case no supervisor will notice and no replacement will be started.`
    );
  }
  paragraphs.push(facts.supervisionReason);
  if (facts.siblingInstancesPossible === true) {
    paragraphs.push(
      `${facts.siblingReason} To apply a change everywhere, use your orchestrator to replace all instances instead.`
    );
  }
  paragraphs.push(
    "Work in progress is not drained. Cron jobs, imports and other background work running at that moment are interrupted, and anyone using the site sees an error until the new process is serving."
  );
  let headline;
  if (facts.supervised === true) {
    headline = "The app should come back on its own.";
    paragraphs.push(
      "Expect the site to be unavailable for a few seconds while the replacement process boots, runs migrations and passes the schema check."
    );
  } else {
    headline = "The app may not come back until someone starts it.";
    paragraphs.push(
      "Because that cannot be established from inside the process, treat this as a one-way action: if nothing is supervising this container, the site stays down until it is started again by hand or redeployed."
    );
  }
  return {
    willComeBack: facts.supervised,
    headline,
    paragraphs,
    requiresTypedConfirmation: facts.supervised !== true,
    exitCode: RESTART_EXIT_CODE
  };
}
function checkRestartConfirmation(facts, confirm) {
  const { requiresTypedConfirmation } = buildRestartPrediction(facts);
  if (!requiresTypedConfirmation) return { ok: true };
  if (typeof confirm !== "string" || confirm.trim() !== RESTART_CONFIRM_PHRASE) {
    return {
      ok: false,
      message: `Supervision could not be established for this environment, so a restart must be confirmed explicitly: send "confirm": "${RESTART_CONFIRM_PHRASE}".`
    };
  }
  return { ok: true };
}
async function shutdownAndExit(server) {
  logger.info("Restart requested \u2014 shutting down", {
    source: "restart",
    exitCode: RESTART_EXIT_CODE
  });
  const { stopProcessReporter } = await import("./process-reporter-KXBKWZZT.js");
  await stopProcessReporter();
  const { cronScheduler } = await import("./cron-E5QG7UCT.js");
  await cronScheduler.stop();
  try {
    const { shutdown: shutdownWebsockets } = await import("./websocket-5E4LBR3L.js");
    shutdownWebsockets();
  } catch (error) {
    logger.error("Failed to shut down the WebSocket server", {
      source: "restart",
      error: error instanceof Error ? error.message : String(error)
    });
  }
  if (server) {
    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const timer = setTimeout(() => {
        try {
          server.closeAllConnections?.();
        } catch {
        }
        done();
      }, HTTP_CLOSE_GRACE_MS);
      timer.unref?.();
      server.close(() => {
        clearTimeout(timer);
        done();
      });
    });
  }
  try {
    const { pool } = await import("./db-SC36JZEE.js");
    await pool.end();
  } catch (error) {
    logger.error("Failed to close the database pool", {
      source: "restart",
      error: error instanceof Error ? error.message : String(error)
    });
  }
  logger.info("Shutdown complete \u2014 exiting", {
    source: "restart",
    exitCode: RESTART_EXIT_CODE
  });
  process.exit(RESTART_EXIT_CODE);
}

// server/modules/system/restart.ts
init_reload_registry();
init_env_restart_pending();
init_configuration_revisions();
init_configuration_cache_registry();
init_configuration_coherency();
init_transaction_context();
async function audit(operation, description, meta) {
  const context = getRequestContext();
  await allowInMaintenanceMode(
    () => storage.logs.create({
      level: "info",
      message: `Storage operation: system.${operation}`,
      source: "storage",
      module: "system",
      operation,
      description,
      userId: context?.userId ?? null,
      userEmail: context?.userEmail ?? null,
      ipAddress: context?.ipAddress ?? null,
      meta
    })
  );
}
function registerRestartRoutes(app, server) {
  app.get("/api/admin/restart/info", requireAccess("admin"), async (_req, res) => {
    try {
      const facts = await getContainerFacts();
      res.setHeader("Cache-Control", "no-store");
      res.json({
        boot: getBootIdentity(),
        // The structured facts, NOT the status plugin's rendered strings.
        // The prediction below is computed from these.
        container: facts,
        prediction: buildRestartPrediction(facts),
        confirmPhrase: RESTART_CONFIRM_PHRASE,
        reloadable: listReloadableSubsystems().map((entry) => ({
          id: entry.id,
          label: entry.label,
          reReads: entry.reReads,
          makesLive: entry.makesLive
        })),
        restartOnly: listRestartOnlySubsystems(),
        pendingRestartVariables: listPendingRestartVariables(),
        // False when this process never reached the baseline step, so the
        // page can say "unknown" instead of implying "nothing is pending".
        pendingRestartKnown: hasRestartBaseline()
      });
    } catch (error) {
      logger.error("Failed to assemble restart page info", {
        source: "restart",
        error: error instanceof Error ? error.message : String(error)
      });
      res.status(500).json({ message: "Failed to load restart information" });
    }
  });
  app.post("/api/admin/restart/reload", requireAccess("admin"), async (req, res) => {
    try {
      const rawIds = (req.body ?? {}).ids;
      let ids;
      if (rawIds !== void 0) {
        if (!Array.isArray(rawIds) || rawIds.some((id) => typeof id !== "string")) {
          res.status(400).json({ message: "ids must be an array of subsystem ids" });
          return;
        }
        const known = new Set(listReloadableSubsystems().map((entry) => entry.id));
        const unknown = rawIds.filter((id) => !known.has(id));
        if (unknown.length > 0) {
          res.status(400).json({ message: `Unknown reloadable subsystem(s): ${unknown.join(", ")}` });
          return;
        }
        ids = rawIds;
      }
      await audit(
        "reload",
        `Reloaded configuration: ${ids ? ids.join(", ") : "all subsystems"}`,
        { subsystems: ids ?? "all" }
      );
      let convergence;
      let results;
      if (ids) {
        results = await runOutsideTransaction(() => runReloads(ids));
      } else {
        await allowInMaintenanceMode(requestGlobalConfigurationInvalidation);
        const refreshed = await configurationCoherency.refreshCommitted();
        results = refreshed;
        convergence = {
          localComplete: results.every((result) => result.ok),
          remote: "eventual",
          pollIntervalMs: CONFIGURATION_POLL_INTERVAL_MS,
          message: "Local results only. Other servers refresh on their next healthy five-second poll; no remote acknowledgments are collected."
        };
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        results,
        convergence,
        // A reload can change the effective value of restart-only variables
        // (the override map is one of the reloadable subsystems), so the page
        // gets a fresh list rather than a stale one.
        pendingRestartVariables: listPendingRestartVariables()
      });
    } catch (error) {
      logger.error("Configuration reload failed", {
        source: "restart",
        error: error instanceof Error ? error.message : String(error)
      });
      res.status(500).json({ message: "Failed to reload configuration" });
    }
  });
  app.post("/api/admin/restart", requireAccess("admin"), async (req, res) => {
    const { bootId } = getBootIdentity();
    try {
      const facts = await getContainerFacts();
      const confirmation = checkRestartConfirmation(facts, (req.body ?? {}).confirm);
      if (!confirmation.ok) {
        res.status(400).json({ message: confirmation.message });
        return;
      }
      await audit(
        "restart",
        `Restarted the application (${facts.platformLabel}, supervised: ${facts.supervised === null ? "unknown" : facts.supervised ? "yes" : "no"})`,
        {
          bootId,
          platform: facts.platform,
          supervised: facts.supervised,
          isPid1: facts.isPid1
        }
      );
    } catch (error) {
      logger.error("Refusing to restart \u2014 the audit entry could not be recorded", {
        source: "restart",
        error: error instanceof Error ? error.message : String(error)
      });
      res.status(500).json({ message: "Could not record the audit entry; restart aborted" });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, bootId });
    const begin = () => {
      void shutdownAndExit(server);
    };
    let started = false;
    const once = () => {
      if (started) return;
      started = true;
      begin();
    };
    res.on("finish", once);
    const fallback = setTimeout(once, 2e3);
    fallback.unref?.();
  });
}
export {
  registerRestartRoutes
};
