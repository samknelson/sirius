import type { Express, Request, RequestHandler } from "express";
import type { WorkerStorage } from "../../storage/workers";
import type { IStorage } from "../../storage";
import type { requireAccess as accessMiddleware } from "../../services/access-policy-evaluator";
import { toPublicWorker } from "../../storage/workers/row-projection";
import {
  formatDisplaySsn,
  isUnchangedSsn,
  WORKER_SSN_VIEW_PERMISSION,
} from "@shared/utils/worker-ssn";

type PublicRecordStorage = {
  workers: Pick<WorkerStorage, "getWorker" | "updateWorkerSSN">;
  contacts: Pick<IStorage["contacts"], "getContact">;
};

type PermissionMiddleware = (permissionKey: string) => RequestHandler;

/** Same worker.view policy for all audiences; none authorizes disclosure. */
export function registerWorkerDetailRoute(
  app: Express,
  requireAccess: typeof accessMiddleware,
  storage: PublicRecordStorage,
): void {
  app.get("/api/workers/:id", requireAccess("worker.view", (req: Request) => req.params.id), async (req, res) => {
    try {
      const worker = await storage.workers.getWorker(req.params.id);
      if (!worker) return res.status(404).json({ message: "Worker not found" });
      const contact = await storage.contacts.getContact(worker.contactId);
      res.json({
        ...toPublicWorker(worker),
        firstName: contact?.given || null,
        lastName: contact?.family || null,
        displayName: contact?.displayName || null,
      });
    } catch {
      res.status(500).json({ message: "Failed to fetch worker" });
    }
  });
}

/**
 * Explicit opt-in reveal of a worker's full SSN. Requires BOTH the explicit
 * `workers.ssn.view` permission (no admin bypass) AND `worker.view` access for
 * the requested worker. Never cached.
 */
export function registerWorkerSsnRevealRoute(
  app: Express,
  requireAccess: typeof accessMiddleware,
  requirePermission: PermissionMiddleware,
  storage: Pick<PublicRecordStorage, "workers">,
): void {
  app.get(
    "/api/workers/:id/ssn",
    requirePermission(WORKER_SSN_VIEW_PERMISSION),
    requireAccess("worker.view", (req: Request) => req.params.id),
    async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Vary", "Cookie");
      try {
        const worker = await storage.workers.getWorker(req.params.id);
        if (!worker) return res.status(404).json({ message: "Worker not found" });
        res.json({ ssn: formatDisplaySsn(worker.ssn) });
      } catch {
        res.status(500).json({ message: "Failed to fetch worker SSN" });
      }
    },
  );
}

/** Call only after worker.edit authorization. Blank clears; the placeholder preserves. */
export async function savePublicWorkerSsn(
  workers: PublicRecordStorage["workers"],
  id: string,
  ssn: string,
) {
  const worker = isUnchangedSsn(ssn)
    ? await workers.getWorker(id)
    : await workers.updateWorkerSSN(id, ssn);
  return worker ? toPublicWorker(worker) : undefined;
}
