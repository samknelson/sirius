import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../../storage";
import { getEffectiveUser } from "../masquerade";
import { WORKER_MERGE_PERMISSION } from "@shared/worker-merge";
import {
  WorkerMergeError,
  compareWorkers,
  previewWorkerMerge,
  runWorkerMerge,
  searchWorkersForMerge,
} from "../../services/worker-merge/merge";
import { previewUploadHoursMove, runUploadHoursMove } from "../../services/worker-merge/move-upload-hours";

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;
type PermissionMiddleware = (permission: string) => Middleware;

const pairSchema = z.object({ keepId: z.string().min(1), removeId: z.string().min(1) });
const runSchema = pairSchema.extend({
  note: z.string().trim().min(1, "A reason is required.").max(2000),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});

const uploadMoveSchema = z.object({
  wizardId: z.string().min(1),
  rowIndex: z.number().int().min(0),
  fromWorkerId: z.string().min(1),
  to: z.union([
    z.object({ workerId: z.string().min(1) }).strict(),
    z.object({ newWorker: z.object({ given: z.string().trim().max(200).nullable(), family: z.string().trim().max(200).nullable() }) }).strict(),
  ]),
});
const uploadMoveRunSchema = uploadMoveSchema.extend({
  note: z.string().trim().min(1, "A reason is required.").max(2000),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});

function fail(res: Response, error: unknown, fallback: string) {
  if (error instanceof WorkerMergeError) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ message: error.errors.map((e) => e.message).join(" ") });
    return;
  }
  console.error("[worker-merge]", error);
  res.status(500).json({ message: fallback });
}

async function actor(req: Request) {
  const { dbUser } = await getEffectiveUser(req.session as any, req.user as any);
  return dbUser ?? null;
}

/**
 * Worker merge API. Every route requires the explicit `worker.merge`
 * permission (no admin bypass; the permission is granted to no role by
 * default).
 */
export function registerWorkerMergeRoutes(
  app: Express,
  requireAuth: Middleware,
  requirePermission: PermissionMiddleware,
): void {
  const guard = [requireAuth, requirePermission(WORKER_MERGE_PERMISSION)];

  app.get("/api/worker-merge/search", ...guard, async (req, res) => {
    try {
      const q = String(req.query.q ?? "").trim();
      if (q.length < 2) {
        res.json([]);
        return;
      }
      const digits = q.replace(/[\s-]/g, "");
      const user = await actor(req);
      const ssnAllowed = /^\d{9}$/.test(digits) && !!user
        && await storage.users.userHasPermission(user.id, "workers.ssn");
      res.json(await searchWorkersForMerge(q, ssnAllowed ? digits : null));
    } catch (error) {
      fail(res, error, "Search failed.");
    }
  });

  app.get("/api/worker-merge/compare", ...guard, async (req, res) => {
    try {
      res.json(await compareWorkers(String(req.query.a ?? ""), String(req.query.b ?? "")));
    } catch (error) {
      fail(res, error, "Could not compare the workers.");
    }
  });

  app.post("/api/worker-merge/preview", ...guard, async (req, res) => {
    try {
      const { keepId, removeId } = pairSchema.parse(req.body);
      res.json(await previewWorkerMerge(keepId, removeId));
    } catch (error) {
      fail(res, error, "The merge preview could not be built. Nothing was changed.");
    }
  });

  app.post("/api/worker-merge/run", ...guard, async (req, res) => {
    try {
      const input = runSchema.parse(req.body);
      const user = await actor(req);
      const result = await runWorkerMerge(input.keepId, input.removeId, {
        actorUserId: user?.id ?? null,
        note: input.note,
        source: "s2-wizard",
        expectedFingerprint: input.fingerprint,
      });
      res.json(result);
    } catch (error) {
      fail(res, error, "The merge could not complete safely. Nothing was changed.");
    }
  });

  // Move one upload row's hours to another worker (existing or new).
  app.post("/api/worker-merge/upload-hours/preview", ...guard, async (req, res) => {
    try {
      res.json(await previewUploadHoursMove(uploadMoveSchema.parse(req.body)));
    } catch (error) {
      fail(res, error, "The move preview could not be built. Nothing was changed.");
    }
  });

  app.post("/api/worker-merge/upload-hours/run", ...guard, async (req, res) => {
    try {
      const { note, fingerprint, ...request } = uploadMoveRunSchema.parse(req.body);
      const user = await actor(req);
      res.json(await runUploadHoursMove(request, {
        actorUserId: user?.id ?? null,
        note,
        expectedFingerprint: fingerprint,
      }));
    } catch (error) {
      fail(res, error, "The hours could not be moved safely. Nothing was changed.");
    }
  });
}
