import type { Express, NextFunction, Request, Response } from "express";
import multer from "multer";
import { z } from "zod";
import { storage } from "../../../../../server/storage";
import { requireAccess } from "../../../../../server/services/access-policy-evaluator";
import { getEffectiveUser } from "../../../../../server/modules/masquerade";
import { logger } from "../../../../../server/logger";
import { WORKER_MERGE_PERMISSION } from "../../../../worker.merge/shared/worker-merge";
import { RECENT_SSN_CHANGE_DAYS } from "../../../shared/worker-identity-review";
import { WorkerMergeError } from "../../../../worker.merge/server/storage/merge";
import { WorkerSsnIdentityError } from "../../storage/workers/ssn-identity";
import { registerMenuBadge } from "../../../../../server/plugins/menu/badges";
import {
  IdentityReviewError,
  confirmIdentityReviewItem,
  confirmIdentityReviewSsn,
  getIdentityReviewDetail,
  listOpenIdentityReviewItems,
  listRecentSsnChanges,
  previewIdentityReviewMove,
  recordIdentityReviewMerged,
  resolveIdentityReviewUpload,
  runIdentityReviewMove,
} from "../../services/worker-identity-review";

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;
type PermissionMiddleware = (permission: string) => Middleware;

const note = z.string().trim().max(2000).optional().nullable();
const noteBody = z.object({ note });
const confirmSsnBody = z.object({
  reportedIdRowId: z.string().min(1),
  choice: z.enum(["keep_actual", "use_reported"]),
  note,
});
const moveTarget = z.union([
  z.object({ workerId: z.string().min(1) }).strict(),
  z.object({ newWorker: z.literal(true) }).strict(),
]);
const movePreviewBody = z.object({ to: moveTarget });
const moveRunBody = z.object({
  to: moveTarget,
  note: z.string().trim().min(1, "A reason is required.").max(2000),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});
const notSameRunBody = moveRunBody.omit({ to: true });
const resolveUploadBody = z.object({
  decision: z.enum(["use_existing", "ssn_changed", "create_new"]),
  workerId: z.string().min(1).optional().nullable(),
  note,
});

const ssnDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const SSN_ERROR_STATUS: Record<string, number> = {
  worker_not_found: 404, not_reported_ssn: 400, invalid_ssn: 400, same_ssn: 400,
  ssn_belongs_to_other_worker: 409, value_held_by_other_worker: 409, document_required: 400,
};

async function viewer(req: Request) {
  const { dbUser } = await getEffectiveUser(req.session as any, req.user as any);
  return dbUser ?? null;
}

async function canAct(userId: string | undefined): Promise<boolean> {
  return !!userId && storage.users.userHasPermission(userId, WORKER_MERGE_PERMISSION);
}

/**
 * Worker Identity Review list (duplicate-workers v2, section 6) and Recent
 * SSN changes. Viewing and the non-moving actions (Confirm, Confirm correct
 * SSN, resolving a stopped upload row, marking a change Checked) need the
 * `staff` policy; moving hours, Not the same person and recording a merge
 * also need `worker.merge`. Responses carry SSN last 4 only.
 */
export function registerWorkerIdentityReviewRoutes(
  app: Express,
  requireAuth: Middleware,
  requirePermission: PermissionMiddleware,
): void {
  registerMenuBadge("workerIdentityReviewOpen", () => storage.workerIdentityReview.countOpen());

  const prefix = "/api/worker-identity-review";
  const view = [requireAuth, requireAccess("staff")];
  const act = [...view, requirePermission(WORKER_MERGE_PERMISSION)];
  const handle = (fallback: string, fn: (req: Request, res: Response) => Promise<unknown>) =>
    async (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "private, no-store");
      try {
        await fn(req, res);
      } catch (error) {
        if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors.map((e) => e.message).join(" ") });
        if (error instanceof IdentityReviewError || error instanceof WorkerMergeError) {
          return res.status(error.status).json({ message: error.message });
        }
        if (error instanceof WorkerSsnIdentityError) {
          return res.status(SSN_ERROR_STATUS[error.code] ?? 400).json({ message: error.message, code: error.code });
        }
        logger.error(fallback, { service: "worker-identity-review", error });
        res.status(500).json({ message: fallback });
      }
    };

  app.get(`${prefix}/items`, ...view, handle("Could not load the review list.", async (req, res) => {
    const user = await viewer(req);
    res.json(await listOpenIdentityReviewItems(await canAct(user?.id)));
  }));

  app.get(`${prefix}/count`, ...view, handle("Could not count review items.", async (_req, res) => {
    res.json({ open: await storage.workerIdentityReview.countOpen() });
  }));

  app.get(`${prefix}/items/:id`, ...view, handle("Could not load the review item.", async (req, res) => {
    const user = await viewer(req);
    res.json(await getIdentityReviewDetail(req.params.id, await canAct(user?.id)));
  }));

  app.post(`${prefix}/items/:id/confirm`, ...view, handle("Could not confirm the item. Nothing was changed.", async (req, res) => {
    const body = noteBody.parse(req.body ?? {});
    const user = await viewer(req);
    await confirmIdentityReviewItem(req.params.id, user?.id ?? null, body.note);
    res.json({ success: true });
  }));

  app.post(`${prefix}/items/:id/confirm-ssn`, ...view, ssnDocUpload.single("file"), handle("Could not confirm the SSN. Nothing was changed.", async (req, res) => {
    const body = confirmSsnBody.parse(req.body ?? {});
    const user = await viewer(req);
    const file = req.file
      ? {
          originalname: req.file.originalname,
          mimetype: req.file.mimetype,
          size: req.file.size,
          buffer: req.file.buffer,
        }
      : undefined;
    await confirmIdentityReviewSsn(req.params.id, user?.id ?? null, { ...body, file });
    res.json({ success: true });
  }));

  app.post(`${prefix}/items/:id/move-hours/preview`, ...act, handle("The move preview could not be built. Nothing was changed.", async (req, res) => {
    const { to } = movePreviewBody.parse(req.body ?? {});
    res.json(await previewIdentityReviewMove(req.params.id, to));
  }));

  app.post(`${prefix}/items/:id/move-hours/run`, ...act, handle("The hours could not be moved safely. Nothing was changed.", async (req, res) => {
    const body = moveRunBody.parse(req.body ?? {});
    const user = await viewer(req);
    res.json(await runIdentityReviewMove(req.params.id, user?.id ?? null, { ...body, notSamePerson: false }));
  }));

  app.post(`${prefix}/items/:id/not-same-person`, ...act, handle("The hours could not be moved safely. Nothing was changed.", async (req, res) => {
    const body = notSameRunBody.parse(req.body ?? {});
    const user = await viewer(req);
    res.json(await runIdentityReviewMove(req.params.id, user?.id ?? null, { ...body, to: { newWorker: true }, notSamePerson: true }));
  }));

  app.post(`${prefix}/items/:id/merged`, ...act, handle("Could not record the merge. Nothing was changed.", async (req, res) => {
    const body = noteBody.parse(req.body ?? {});
    const user = await viewer(req);
    await recordIdentityReviewMerged(req.params.id, user?.id ?? null, body.note);
    res.json({ success: true });
  }));

  app.post(`${prefix}/items/:id/resolve-upload`, ...view, handle("Could not resolve the row. Nothing was changed.", async (req, res) => {
    const body = resolveUploadBody.parse(req.body ?? {});
    const user = await viewer(req);
    await resolveIdentityReviewUpload(req.params.id, user?.id ?? null, body);
    res.json({ success: true });
  }));

  app.get(`${prefix}/ssn-changes`, ...view, handle("Could not load recent SSN changes.", async (_req, res) => {
    res.json({ days: RECENT_SSN_CHANGE_DAYS, changes: await listRecentSsnChanges(RECENT_SSN_CHANGE_DAYS) });
  }));

  app.post(`${prefix}/ssn-changes/:id/checked`, ...view, handle("Could not mark the change checked.", async (req, res) => {
    const ok = await storage.workerSsnIdentity.markHistoryChecked(req.params.id);
    if (!ok) return res.status(404).json({ message: "SSN change not found." });
    res.json({ success: true });
  }));
}
