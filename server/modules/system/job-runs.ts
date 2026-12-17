import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { jobRunHistoryQuerySchema, type JobRunView } from "@shared/job-runs";
import { storage } from "../../storage";
import { buildContext, checkAccessInline } from "../../services/access-policy-evaluator";
import { cancelLocalJobRun, getJobRunAccessChecker } from "../../services/job-runs";

const runIdParamSchema = z.string().trim().min(1).max(128);

async function canAccessJobRun(run: JobRunView, req: Request): Promise<boolean> {
  const adminCheck = await checkAccessInline(req, "admin");
  if (adminCheck.granted) return true;

  const ctx = await buildContext(req);
  if (run.triggeredBy && ctx.user?.id && run.triggeredBy === ctx.user.id) {
    return true;
  }

  if (run.entityType) {
    const checker = getJobRunAccessChecker(run.entityType);
    if (checker) {
      return Boolean(await checker(run, req));
    }
  }

  return false;
}

export function registerJobRunRoutes(
  app: Express,
  requireAuth: RequestHandler,
  requireAccess: (policy: string) => RequestHandler,
) {
  app.get("/api/job-runs", requireAccess("admin"), async (req, res) => {
    const query = jobRunHistoryQuerySchema.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: "Invalid query parameters for job runs." });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    try {
      await storage.jobRuns.reconcileOrphaned().catch(() => 0);
      const { kind, pluginKind, pluginId, configurationId } = query.data;
      const [running, history] = await Promise.all([
        storage.jobRuns.listRunning({ kind, pluginKind, pluginId, configurationId }),
        storage.jobRuns.listHistory(query.data),
      ]);
      res.json({ running, history });
    } catch {
      res.status(503).json({ error: "Job runs inventory is unavailable." });
    }
  });

  app.get("/api/job-runs/:id", requireAuth, async (req, res) => {
    const parsedId = runIdParamSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ error: "Invalid job run ID." });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    try {
      let run = await storage.jobRuns.get(parsedId.data);
      if (!run) {
        res.status(404).json({ error: "Job run not found." });
        return;
      }
      if (!(await canAccessJobRun(run, req))) {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      if (run.status === "running") {
        const reconciled = await storage.jobRuns.reconcileOrphaned().catch(() => 0);
        if (reconciled > 0) {
          run = (await storage.jobRuns.get(parsedId.data)) ?? run;
        }
      }
      res.json(run);
    } catch {
      res.status(503).json({ error: "Job run status is unavailable." });
    }
  });

  app.post("/api/job-runs/:id/cancel", requireAuth, async (req, res) => {
    const parsedId = runIdParamSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ error: "Invalid job run ID." });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    try {
      const existing = await storage.jobRuns.get(parsedId.data);
      if (!existing) {
        res.status(404).json({ error: "Job run not found." });
        return;
      }
      if (!(await canAccessJobRun(existing, req))) {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      if (existing.status !== "running") {
        res.status(409).json({ error: `Job run is already ${existing.status}.`, run: existing });
        return;
      }
      const updated = await storage.jobRuns.requestCancel(parsedId.data);
      cancelLocalJobRun(parsedId.data);
      if (!updated) {
        const latest = await storage.jobRuns.get(parsedId.data);
        res.status(409).json({ error: "Job run is no longer running.", run: latest });
        return;
      }
      res.json(updated);
    } catch {
      res.status(503).json({ error: "Unable to request cancellation." });
    }
  });
}
