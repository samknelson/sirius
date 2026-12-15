import type { Express, RequestHandler } from "express";
import { readMaskState, type MaskPolicy } from "../shared/mask-mode";

export interface MaskModeRouteDeps {
  requireComponent: RequestHandler;
  requireAuth: RequestHandler;
  requirePermission: RequestHandler;
  transition(sid: string, expectedRevision: number, mode: "on" | "off"): Promise<MaskPolicy | null>;
}

/**
 * Display preference endpoints only. Uses the already-loaded Express session
 * and cached component state so GET /api/mask-mode/state runs zero extra
 * database queries. Ordinary application requests never touch these routes.
 */
export function registerMaskModeRoutes(app: Express, deps: MaskModeRouteDeps): void {
  const gates = [deps.requireComponent, deps.requireAuth, deps.requirePermission];

  app.get(["/mask-mode", "/mask-mode/client.js"], deps.requireComponent, (_req, res) => {
    res.redirect(303, "/");
  });

  app.get("/api/mask-mode/state", ...gates, (req, res) => {
    res.setHeader("Cache-Control", "no-store, private");
    const session = req.session as unknown as Record<string, unknown> | undefined;
    const state = readMaskState(session?.maskMode);
    // Legacy unknown/revoked sessions upgrade in place: no forced logout.
    const mode = state.mode === "on" ? "on" : "off";
    return res.json({
      version: 1,
      revision: state.revision,
      mode,
      enabled: true,
      canToggle: true,
      authenticated: true,
    });
  });

  app.post("/api/mask-mode/state", ...gates, async (req, res) => {
    res.setHeader("Cache-Control", "no-store, private");
    const origin = req.get("origin");
    try {
      if (!origin || new URL(origin).host !== req.get("host") || !req.is("application/json")) {
        return res.status(403).json({ message: "Invalid request origin or content type." });
      }
    } catch {
      return res.status(403).json({ message: "Invalid request origin or content type." });
    }
    const body = req.body;
    if (
      !body ||
      !["on", "off"].includes(body.mode) ||
      !Number.isSafeInteger(body.revision) ||
      body.revision < 0 ||
      Object.keys(body).some(k => !["mode", "revision", "acknowledged"].includes(k))
    ) {
      return res.status(400).json({ message: "Invalid Mask Mode preference." });
    }
    try {
      const after = await deps.transition(req.sessionID, body.revision, body.mode);
      if (!after) {
        return res.status(409).json({ message: "Mask Mode changed in another tab. Retry." });
      }
      if (req.session) {
        (req.session as unknown as Record<string, unknown>).maskMode = after;
      }
      return res.json(after);
    } catch {
      return res.status(503).json({
        message: "Mask Mode state could not be checked. Screen masking is not confirmed; retry before recording.",
      });
    }
  });

  app.all("/api/mask-mode/state", ...gates, (_req, res) => {
    res.setHeader("Cache-Control", "no-store, private");
    return res.status(405).json({ message: "Method not allowed" });
  });

  app.all("/api/mask-mode/*", ...gates, (_req, res) => {
    res.setHeader("Cache-Control", "no-store, private");
    return res.status(410).json({ message: "The training view has been retired. Return to the application." });
  });
}
