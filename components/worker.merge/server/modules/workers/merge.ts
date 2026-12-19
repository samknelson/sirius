import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../../../../../server/storage";
import { getEffectiveUser } from "../../../../../server/modules/masquerade";
import { WORKER_MERGE_PERMISSION } from "../../../shared/worker-merge";
import {
  WorkerMergeError,
  compareWorkers,
  searchWorkersForMerge,
} from "../../storage/merge";

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;
type PermissionMiddleware = (permission: string) => Middleware;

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

}
