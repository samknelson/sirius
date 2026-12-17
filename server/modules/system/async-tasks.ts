import type { Express, Request, RequestHandler } from "express";
import { z } from "zod";
import { asyncTaskHistoryQuerySchema, type AsyncTaskView } from "@shared/async-tasks";
import { storage } from "../../storage";
import { buildContext, checkAccessInline } from "../../services/access-policy-evaluator";
import { cancelLocalAsyncTask, getAsyncTaskAccessChecker } from "../../services/async-tasks";

const uuidParamSchema = z.string().uuid();

async function canAccessTask(task: AsyncTaskView, req: Request): Promise<boolean> {
  const adminCheck = await checkAccessInline(req, "admin");
  if (adminCheck.granted) return true;

  const ctx = await buildContext(req);
  if (task.createdByUserId && ctx.user?.id && task.createdByUserId === ctx.user.id) {
    return true;
  }

  if (task.entityType) {
    const checker = getAsyncTaskAccessChecker(task.entityType);
    if (checker) {
      return Boolean(await checker(task, req));
    }
  }

  return false;
}

export function registerAsyncTaskRoutes(
  app: Express,
  requireAuth: RequestHandler,
  requireAccess: (policy: string) => RequestHandler,
) {
  app.get("/api/async-tasks", requireAccess("admin"), async (req, res) => {
    const query = asyncTaskHistoryQuerySchema.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: "Invalid query parameters for async tasks." });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    try {
      await storage.asyncTasks.reconcileOrphaned().catch(() => 0);
      const [running, history] = await Promise.all([
        storage.asyncTasks.listRunning(),
        storage.asyncTasks.listHistory(query.data),
      ]);
      res.json({ running, history });
    } catch {
      res.status(503).json({ error: "Async task inventory is unavailable." });
    }
  });

  app.get("/api/async-tasks/:id", requireAuth, async (req, res) => {
    const parsedId = uuidParamSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ error: "Invalid async task ID." });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    try {
      let task = await storage.asyncTasks.get(parsedId.data);
      if (!task) {
        res.status(404).json({ error: "Async task not found." });
        return;
      }
      if (!(await canAccessTask(task, req))) {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      if (task.status === "running") {
        const reconciled = await storage.asyncTasks.reconcileOrphaned().catch(() => 0);
        if (reconciled > 0) {
          task = (await storage.asyncTasks.get(parsedId.data)) ?? task;
        }
      }
      res.json(task);
    } catch {
      res.status(503).json({ error: "Async task status is unavailable." });
    }
  });

  app.post("/api/async-tasks/:id/cancel", requireAuth, async (req, res) => {
    const parsedId = uuidParamSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ error: "Invalid async task ID." });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    try {
      const existing = await storage.asyncTasks.get(parsedId.data);
      if (!existing) {
        res.status(404).json({ error: "Async task not found." });
        return;
      }
      if (!(await canAccessTask(existing, req))) {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      if (existing.status !== "running") {
        res.status(409).json({ error: `Task is already ${existing.status}.`, task: existing });
        return;
      }
      const updated = await storage.asyncTasks.requestCancel(parsedId.data);
      cancelLocalAsyncTask(parsedId.data);
      if (!updated) {
        const latest = await storage.asyncTasks.get(parsedId.data);
        res.status(409).json({ error: "Task is no longer running.", task: latest });
        return;
      }
      res.json(updated);
    } catch {
      res.status(503).json({ error: "Unable to request cancellation." });
    }
  });
}
