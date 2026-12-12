import type { Express } from "express";
import { storage } from "../storage";
import { logger } from "../logger";
import { createMaskModeMiddleware } from "./middleware";
import { maskModePermissions } from "./permissions";
import { onMaskComponentChanged, readMaskComponent } from "../storage/system/mask-component";

function failureCause(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { error: String(error) };
  const code = (error as { code?: unknown }).code;
  return { error: error.message, errorName: error.name, ...(code != null ? { code: String(code) } : {}) };
}

let componentPushInstalled = false;

export function installMaskMode(app: Express): void {
  app.use(createMaskModeMiddleware({
    component: readMaskComponent,
    read: sid => storage.sessions.getSessionData(sid),
    transition: (sid, expected, mode) => storage.sessions.transitionMaskMode(sid, expected, mode),
    permissions: maskModePermissions(storage.users),
    reportFailure: (error, req) => logger.error("Mask Mode state could not be answered", {
      service: "privacy", method: req.method, path: req.path, ...failureCause(error),
    }),
  }));
  if (!componentPushInstalled) {
    componentPushInstalled = true;
    // Enable/disable reaches open tabs once, through the existing socket.
    onMaskComponentChanged(() => {
      void import("../services/websocket")
        .then(({ broadcastMaskModeChanged }) => broadcastMaskModeChanged())
        .catch(error => logger.warn("Mask Mode change push failed", { service: "privacy", ...failureCause(error) }));
    });
  }
}
