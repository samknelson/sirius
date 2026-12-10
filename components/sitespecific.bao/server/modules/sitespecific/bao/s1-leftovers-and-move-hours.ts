import type { Express, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { WORKER_MERGE_PERMISSION } from "../../../../../worker.merge/shared/worker-merge";
import type { S1LeftoverListResponse } from "../../../../../worker.duplicates/shared/worker-duplicates";
import { getEffectiveUser } from "../../../../../../server/modules/masquerade";
import { requireComponent } from "../../../../../../server/modules/components";
import { storage } from "../../../../../../server/storage";
import { WorkerMergeError } from "../../../../../worker.merge/server/storage/merge";
import { previewUploadHoursMove, runUploadHoursMove } from "../../../storage/move-upload-hours";
import { S1LeftoverDeleteError, deleteS1Leftover, listS1Leftovers } from "../../../storage/s1-leftovers";

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;
type PermissionMiddleware = (permission: string) => Middleware;

const uploadMoveTarget = z.union([
  z.object({ workerId: z.string().min(1) }),
  z.object({
    newWorker: z.object({
      given: z.string().trim().min(1, "First name is required.").max(200),
      family: z.string().trim().min(1, "Last name is required.").max(200),
    }),
  }),
]);
const uploadMoveSchema = z.object({
  wizardId: z.string().min(1),
  rowIndex: z.number().int().min(0),
  fromWorkerId: z.string().min(1),
  to: uploadMoveTarget,
});
const uploadMoveRunSchema = uploadMoveSchema.extend({
  note: z.string().trim().min(1, "A reason is required.").max(2000),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});

async function resolveActor(req: Request) {
  const { dbUser } = await getEffectiveUser(req.session as any, req.user as any);
  return dbUser ?? undefined;
}

export function registerBaoWorkerMergeAndLeftoversRoutes(
  app: Express,
  requireAuth: Middleware,
  requirePermission: PermissionMiddleware,
): void {
  const baoGate = requireComponent("sitespecific.bao");
  const mergeGuard = [requireAuth, baoGate, requirePermission(WORKER_MERGE_PERMISSION)];

  app.post("/api/worker-merge/upload-hours/preview", ...mergeGuard, async (req, res) => {
    try {
      res.json(await previewUploadHoursMove(uploadMoveSchema.parse(req.body)));
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ message: "Invalid input.", errors: error.errors });
      if (error instanceof WorkerMergeError) return res.status(error.status).json({ message: error.message });
      return res.status(500).json({ message: "The move preview could not be built. Nothing was changed." });
    }
  });

  app.post("/api/worker-merge/upload-hours/run", ...mergeGuard, async (req, res) => {
    try {
      const { note, fingerprint, ...request } = uploadMoveRunSchema.parse(req.body);
      const user = await resolveActor(req);
      res.json(await runUploadHoursMove(request, {
        actorUserId: user?.id ?? null,
        note,
        expectedFingerprint: fingerprint,
      }));
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ message: "Invalid input.", errors: error.errors });
      if (error instanceof WorkerMergeError) return res.status(error.status).json({ message: error.message });
      return res.status(500).json({ message: "The hours could not be moved safely. Nothing was changed." });
    }
  });

  const viewLeftovers = [requireAuth, baoGate, requirePermission("staff")];
  const actLeftovers = [requireAuth, baoGate, requirePermission(WORKER_MERGE_PERMISSION)];

  app.get("/api/worker-duplicates/s1-leftovers", ...viewLeftovers, async (req, res) => {
    try {
      const user = await resolveActor(req);
      const canAct = user?.id ? await storage.users.userHasPermission(user.id, WORKER_MERGE_PERMISSION) : false;
      const list = await listS1Leftovers();
      const body: S1LeftoverListResponse = { ...list, canAct };
      res.json(body);
    } catch {
      res.status(500).json({ message: "Could not load S1 leftovers." });
    }
  });

  app.delete("/api/worker-duplicates/s1-leftovers/:workerId", ...actLeftovers, async (req, res) => {
    try {
      const user = await resolveActor(req);
      await deleteS1Leftover(req.params.workerId, user?.id ?? null);
      res.json({ success: true });
    } catch (error) {
      if (error instanceof S1LeftoverDeleteError) return res.status(error.status).json({ message: error.message });
      return res.status(500).json({ message: "Could not delete the worker. Nothing was changed." });
    }
  });
}
