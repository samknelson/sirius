import type { Express, NextFunction, Request, Response } from "express";
import multer from "multer";
import { z } from "zod";
import { storage } from "../../../../../server/storage";
import { checkAccessInline, requireAccess } from "../../../../../server/services/access-policy-evaluator";
import { requireComponent } from "../../../../../server/modules/components";
import { getEffectiveUser } from "../../../../../server/modules/masquerade";
import { logger } from "../../../../../server/logger";
import { WORKER_MERGE_PERMISSION } from "../../../../worker.merge/shared/worker-merge";
import {
  RECENT_SSN_CHANGE_DAYS,
  parseIdentityReviewQueueFilter,
  parseIdentityReviewSort,
  parseIdentityReviewStatus,
} from "../../../shared/worker-identity-review";
import { WorkerMergeError } from "../../../../worker.merge/server/storage/merge";
import { WorkerSsnIdentityError } from "../../storage/workers/ssn-identity";
import { registerMenuBadge } from "../../../../../server/plugins/menu/badges";
import {
  IdentityReviewError,
  confirmIdentityReviewItem,
  confirmIdentityReviewSsn,
  getEmployerSsnChangeEligibility,
  getIdentityReviewDetail,
  getIdentityReviewNeighbors,
  listOpenIdentityReviewItems,
  listRecentSsnChanges,
  previewIdentityReviewMove,
  recordIdentityReviewMerged,
  reportEmployerSsnChange,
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
const reportSsnChangeBody = z.object({
  newSsn: z.string().trim().min(1, "New SSN is required."),
  employerId: z.string().trim().min(1).optional().nullable(),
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
    const status = parseIdentityReviewStatus(req.query.status);
    const filter = parseIdentityReviewQueueFilter(req.query.filter);
    const sort = parseIdentityReviewSort(req.query.sort);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;
    const workerId = typeof req.query.workerId === "string" ? req.query.workerId.trim() : undefined;
    const page = typeof req.query.page === "string" ? Number.parseInt(req.query.page, 10) : 1;
    const pageSize = typeof req.query.pageSize === "string" ? Number.parseInt(req.query.pageSize, 10) : 50;
    res.json(await listOpenIdentityReviewItems(await canAct(user?.id), {
      status,
      filter,
      sort,
      search,
      workerId,
      page: Number.isFinite(page) && page >= 1 ? page : 1,
      pageSize: Number.isFinite(pageSize) && pageSize >= 1 ? pageSize : 50,
    }));
  }));

  app.get(`${prefix}/count`, ...view, handle("Could not count review items.", async (_req, res) => {
    res.json({ open: await storage.workerIdentityReview.countOpen() });
  }));

  app.get(`${prefix}/items/:id/neighbors`, ...view, handle("Could not load queue navigation.", async (req, res) => {
    const status = parseIdentityReviewStatus(req.query.status);
    const filter = parseIdentityReviewQueueFilter(req.query.filter);
    const sort = parseIdentityReviewSort(req.query.sort);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;
    const workerId = typeof req.query.workerId === "string" ? req.query.workerId.trim() : undefined;
    res.json(await getIdentityReviewNeighbors(req.params.id, {
      status,
      filter,
      sort,
      search,
      workerId,
    }));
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

  // GET /api/workers/:workerId/names - Aliases and preferred name, with the
  // employer that reported each (staff only: they come from employer uploads).
  app.get("/api/workers/:workerId/names", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const names = await storage.contactNames.listByWorker(req.params.workerId);
      res.json(names.map((n) => ({
        id: n.id, kind: n.kind, given: n.given, middle: n.middle, family: n.family,
        source: n.source, employerId: n.employerId, employerName: n.employerName,
        firstSeen: n.firstSeen, lastSeen: n.lastSeen,
      })));
    } catch (error) {
      console.error("Error fetching worker names:", error);
      res.status(500).json({ message: "Failed to fetch worker names" });
    }
  });

  // GET /api/workers/:workerId/ssn-history - Every change of the worker's SSN
  // (staff only). Full SSNs are reduced to the last 4 here.
  app.get("/api/workers/:workerId/ssn-history", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const last4 = (ssn: string | null) => (ssn ? ssn.replace(/\D/g, "").slice(-4) : null);
      const rows = await storage.workerSsnIdentity.listHistoryByWorker(req.params.workerId);
      res.json(rows.map((r) => ({
        id: r.id, oldSsnLast4: last4(r.oldSsn), newSsnLast4: last4(r.newSsn), changedAt: r.changedAt,
        changedByEmail: r.changedByEmail, employerName: r.employerName, documentFileId: r.documentFileId,
        documentFileName: r.documentFileName, reason: r.reason, note: r.note, checkedAt: r.checkedAt,
      })));
    } catch (error) {
      console.error("Error fetching SSN history:", error);
      res.status(500).json({ message: "Failed to fetch SSN history" });
    }
  });

  const ssnErrorStatus: Record<string, number> = {
    worker_not_found: 404, not_reported_ssn: 400, invalid_ssn: 400, same_ssn: 400,
    ssn_belongs_to_other_worker: 409, value_held_by_other_worker: 409, document_required: 400,
  };
  const sendSsnError = (res: any, error: unknown, fallback: string) => {
    if (error instanceof Error && error.name === "WorkerSsnIdentityError" && "code" in error) {
      const code = String((error as { code: unknown }).code);
      return res.status(ssnErrorStatus[code] ?? 400).json({ message: error.message, code });
    }
    console.error(fallback, error);
    return res.status(500).json({ message: fallback });
  };

  // POST /api/workers/:workerId/ssn/confirm - "Confirm correct SSN" for a
  // Reported SSN (unconfirmed): keep the actual SSN, or use the reported one.
  app.post("/api/workers/:workerId/ssn/confirm", requireAuth, requirePermission("staff"), async (req, res) => {
    const { reportedIdRowId, choice, note } = req.body ?? {};
    if (typeof reportedIdRowId !== "string" || !reportedIdRowId) {
      return res.status(400).json({ message: "reportedIdRowId is required" });
    }
    if (choice !== "keep_actual" && choice !== "use_reported") {
      return res.status(400).json({ message: "choice must be keep_actual or use_reported" });
    }
    try {
      res.json(await storage.workerSsnIdentity.confirmCorrectSsn({
        workerId: req.params.workerId, reportedIdRowId, choice,
        note: typeof note === "string" ? note : null,
      }));
    } catch (error) {
      sendSsnError(res, error, "Failed to confirm the SSN");
    }
  });

  // POST /api/workers/:workerId/ssn/replace - documented SSN change: the old
  // SSN becomes Previous SSN. Requires an SSN document attached to the worker.
  app.post("/api/workers/:workerId/ssn/replace", requireAuth, requirePermission("staff"), async (req, res) => {
    const { newSsn, documentFileId, note } = req.body ?? {};
    if (typeof newSsn !== "string" || !newSsn.trim()) {
      return res.status(400).json({ message: "newSsn is required" });
    }
    if (typeof documentFileId !== "string" || !documentFileId) {
      return res.status(400).json({ message: "An SSN document is required to replace an SSN" });
    }
    try {
      res.json(await storage.workerSsnIdentity.replaceSsn({
        workerId: req.params.workerId, newSsn, documentFileId,
        note: typeof note === "string" ? note : null,
      }));
    } catch (error) {
      sendSsnError(res, error, "Failed to replace the SSN");
    }
  });

  const identityComponent = requireComponent("worker.identity");
  const requireEmployerOrStaff: Middleware = async (req, res, next) => {
    try {
      const user = await viewer(req);
      if (!user) return res.status(401).json({ message: "Not authenticated." });
      const [isStaff, isEmployer] = await Promise.all([
        storage.users.userHasPermission(user.id, "staff"),
        storage.users.userHasPermission(user.id, "employer"),
      ]);
      if (!isStaff && !isEmployer) {
        return res.status(403).json({ message: "You do not have permission to report an SSN change." });
      }
      return next();
    } catch (error) {
      logger.error("Failed to authorize SSN change report", { service: "worker-identity-review", error });
      return res.status(500).json({ message: "Could not verify access." });
    }
  };

  // GET /api/workers/:workerId/ssn/report-change/eligibility - Employers the
  // signed-in employer user can report an SSN change on behalf of for this worker.
  app.get(
    "/api/workers/:workerId/ssn/report-change/eligibility",
    requireAuth,
    identityComponent,
    handle("Could not check SSN change eligibility.", async (req, res) => {
      const user = await viewer(req);
      res.json(await getEmployerSsnChangeEligibility(req.params.workerId, user?.id ?? null, user?.email));
    }),
  );

  // POST /api/workers/:workerId/ssn/report-change - Employer-scoped SSN change
  // report outside uploads. Never replaces workers.ssn directly: saves
  // Reported SSN (unconfirmed), attaches optional SSN document, and opens
  // "Employer reports this worker's SSN changed" for fund review.
  app.post(
    "/api/workers/:workerId/ssn/report-change",
    requireAuth,
    identityComponent,
    requireEmployerOrStaff,
    ssnDocUpload.single("file"),
    handle("Could not report the SSN change. Nothing was changed.", async (req, res) => {
      const body = reportSsnChangeBody.parse(req.body ?? {});
      const user = await viewer(req);
      if (!user) return res.status(401).json({ message: "Not authenticated." });

      let employerId = body.employerId ?? null;
      if (employerId) {
        const access = await checkAccessInline(req, "employer.mine", employerId);
        if (!access.granted) {
          return res.status(403).json({ message: "You are not authorized to report an SSN change for this employer." });
        }
      } else {
        const eligibility = await getEmployerSsnChangeEligibility(req.params.workerId, user.id, user.email);
        if (eligibility.employers.length === 0) {
          return res.status(403).json({ message: "You can only report an SSN change for a worker your employer reports." });
        }
        if (eligibility.employers.length > 1) {
          return res.status(400).json({ message: "Select which employer is reporting this SSN change." });
        }
        employerId = eligibility.employers[0].id;
      }

      const file = req.file
        ? {
            originalname: req.file.originalname,
            mimetype: req.file.mimetype,
            size: req.file.size,
            buffer: req.file.buffer,
          }
        : undefined;

      const result = await reportEmployerSsnChange({
        workerId: req.params.workerId,
        employerId,
        newSsn: body.newSsn,
        userId: user.id,
        file,
      });
      res.status(201).json(result);
    }),
  );
}
