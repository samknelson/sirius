import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../../storage";
import { requireAccess } from "../../services/access-policy-evaluator";
import { getEffectiveUser } from "../masquerade";
import { logger } from "../../logger";
import { WORKER_MERGE_PERMISSION } from "@shared/worker-merge";
import { DUPLICATE_CANDIDATE_LEVELS, type DuplicatePairListResponse, type S1LeftoverListResponse } from "@shared/worker-duplicates";
import {
  countOpenDuplicateCandidates,
  getLatestDuplicateScan,
  listOpenDuplicateCandidates,
  markDuplicateCandidateNotDuplicate,
} from "../../storage/workers/duplicate-candidates";
import { S1LeftoverDeleteError, deleteS1Leftover, listS1Leftovers } from "../../services/worker-duplicates/s1-leftovers";

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;
type PermissionMiddleware = (permission: string) => Middleware;

const listQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  level: z.enum(DUPLICATE_CANDIDATE_LEVELS).optional(),
});
const notDuplicateBody = z.object({ note: z.string().trim().max(2000).optional() });

async function viewer(req: Request) {
  const { dbUser } = await getEffectiveUser(req.session as any, req.user as any);
  return dbUser ?? null;
}

async function canAct(userId: string | undefined): Promise<boolean> {
  return !!userId && storage.users.userHasPermission(userId, WORKER_MERGE_PERMISSION);
}

/**
 * Possible Duplicate Workers report API. Viewing needs the `staff` policy;
 * every action (Not a duplicate, deleting an S1 leftover) additionally needs
 * the explicit `worker.merge` permission, like the merge wizard itself.
 */
export function registerPossibleDuplicateWorkerRoutes(
  app: Express,
  requireAuth: Middleware,
  requirePermission: PermissionMiddleware,
): void {
  const prefix = "/api/worker-duplicates";
  const view = [requireAuth, requireAccess("staff")];
  const act = [...view, requirePermission(WORKER_MERGE_PERMISSION)];
  const handle = (fallback: string, fn: (req: Request, res: Response) => Promise<unknown>) =>
    async (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "private, no-store");
      try {
        await fn(req, res);
      } catch (error) {
        if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors.map((e) => e.message).join(" ") });
        if (error instanceof S1LeftoverDeleteError) {
          return res.status(error.status).json({ message: error.message, references: error.references });
        }
        logger.error(fallback, { service: "worker-duplicates", error });
        res.status(500).json({ message: fallback });
      }
    };

  app.get(`${prefix}/pairs`, ...view, handle("Could not load possible duplicate workers.", async (req, res) => {
    const q = listQuery.parse(req.query);
    const user = await viewer(req);
    const scan = await getLatestDuplicateScan();
    const [list, countsByLevel, allowed] = await Promise.all([
      listOpenDuplicateCandidates(q),
      countOpenDuplicateCandidates(),
      canAct(user?.id),
    ]);
    const body: DuplicatePairListResponse = {
      rows: list.rows, total: list.total, page: q.page, pageSize: q.pageSize, countsByLevel, scan, canAct: allowed,
    };
    res.json(body);
  }));

  app.post(`${prefix}/pairs/:id/not-duplicate`, ...act, handle("Could not record the decision. Nothing was changed.", async (req, res) => {
    const { note } = notDuplicateBody.parse(req.body ?? {});
    const user = await viewer(req);
    const result = await markDuplicateCandidateNotDuplicate(req.params.id, user?.id ?? null, note || null);
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.json({ success: true });
  }));

  app.get(`${prefix}/s1-leftovers`, ...view, handle("Could not load S1 leftovers.", async (req, res) => {
    const user = await viewer(req);
    const [list, allowed] = await Promise.all([listS1Leftovers(), canAct(user?.id)]);
    const body: S1LeftoverListResponse = { ...list, canAct: allowed };
    res.json(body);
  }));

  app.delete(`${prefix}/s1-leftovers/:workerId`, ...act, handle("Could not delete the worker. Nothing was changed.", async (req, res) => {
    const user = await viewer(req);
    await deleteS1Leftover(req.params.workerId, user?.id ?? null);
    res.json({ success: true });
  }));
}
