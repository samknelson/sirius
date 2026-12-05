import type { ComponentStartup } from "../../../../../server/services/component/startup-types";
import { storage } from "../../../../../server/storage";
import { requireComponent } from "../../../../../server/modules/components";
import { readAvailableTrustRelationships } from "../../relationship-evidence";
import { getDatabaseError } from "@shared/utils/database-error";
import { getWorkerCurrentBenefits } from "./current-benefits";

const requireBenefits = requireComponent("trust.benefits");

export const registerEarlyRoutes: NonNullable<ComponentStartup["registerEarlyRoutes"]> =
  (app, requireAuth, _permission, requireAccess) => {
  // GET /api/workers/benefits/current - Get current month benefits for all workers
  app.get("/api/workers/benefits/current", requireAuth, requireAccess("worker.list"), requireBenefits, async (req, res) => {
    try {
      const workerBenefits = await storage.workerCurrentBenefits.getCurrent();
      res.json(workerBenefits);
    } catch (error) {
      console.error("Failed to fetch worker current benefits:", error);
      res.status(500).json({ message: "Failed to fetch worker current benefits" });
    }
  });
};

export const registerWorkerBenefitRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, requireAuth, requirePermission, requireAccess) => {
  // GET /api/workers/:workerId/benefits - Get all benefits for a worker.
  app.get("/api/workers/:workerId/benefits", requireAccess('worker.view', req => req.params.workerId), requireBenefits, async (req, res) => {
    try {
      const { workerId } = req.params;
      const benefits = await storage.trust.wmb.getWorkerBenefits(workerId);

      // The optional relationship owner supplies display facts. Keep raw IDs
      // and return a null display record when that authority is unavailable.
      const relationIds = Array.from(
        new Set(
          benefits
            .map((b: any) => b.sourceRelationId)
            .filter((id: string | null): id is string => !!id),
        ),
      );
      const sourceRelationById = new Map<string, { id: string; relationTypeName: string | null; sourceWorkerId: string | null; sourceWorkerName: string }>();
      if (relationIds.length > 0) {
        const relations = (await readAvailableTrustRelationships({ kind: "ids", ids: relationIds })) ?? [];
        const nameByWorkerId = new Map<string, { id: string | null; name: string }>();
        for (const rel of relations) {
          if (!nameByWorkerId.has(rel.worker1)) {
            const worker = await storage.workers.getWorker(rel.worker1);
            nameByWorkerId.set(rel.worker1, worker
              ? { id: rel.worker1, name: await storage.workers.getWorkerDisplayName(rel.worker1) }
              : { id: null, name: "Unknown worker" });
          }
          sourceRelationById.set(rel.id, {
            id: rel.id,
            relationTypeName: rel.relationTypeName,
            sourceWorkerId: nameByWorkerId.get(rel.worker1)!.id,
            sourceWorkerName: nameByWorkerId.get(rel.worker1)!.name,
          });
        }
      }
      res.json(
        benefits.map((b: any) => ({
          ...b,
          sourceRelation: b.sourceRelationId
            ? sourceRelationById.get(b.sourceRelationId) ?? null
            : null,
        })),
      );
    } catch (error) {
      console.error("Failed to fetch worker benefits:", error);
      res.status(500).json({ message: "Failed to fetch worker benefits" });
    }
  });

  app.get("/api/workers/:workerId/benefits/current", requireAccess('worker.view', req => req.params.workerId), requireBenefits, async (req, res) => {
    try {
      const { workerId } = req.params;
      const rows = await getWorkerCurrentBenefits(workerId);
      res.json(rows);
    } catch (error) {
      console.error("Failed to fetch current worker benefits:", error);
      res.status(500).json({ message: "Failed to fetch current worker benefits" });
    }
  });

  app.post("/api/workers/:workerId/benefits", requireAuth, requirePermission("staff"), requireBenefits, async (req, res) => {
    try {
      const { workerId } = req.params;
      const { month, year, employerId, benefitId } = req.body;

      if (!month || !year || !employerId || !benefitId) {
        return res.status(400).json({
          message: "Month, year, employer ID, and benefit ID are required",
        });
      }

      const wmb = await storage.trust.wmb.createWorkerBenefit({
        workerId, month, year, employerId, benefitId,
      });

      res.status(201).json(wmb);
    } catch (error: any) {
      console.error("Failed to create worker benefit:", error);
      if (error.message?.includes("duplicate key") || getDatabaseError(error)?.code === "23505") {
        return res.status(409).json({
          message: "This benefit entry already exists for this worker, employer, and month/year",
        });
      }
      res.status(500).json({ message: "Failed to create worker benefit" });
    }
  });

  app.delete("/api/worker-benefits/:id", requireAuth, requirePermission("staff"), requireBenefits, async (req, res) => {
    try {
      const { id } = req.params;
      const deleted = await storage.trust.wmb.deleteWorkerBenefit(id);

      if (!deleted) {
        return res.status(404).json({ message: "Worker benefit not found" });
      }

      res.status(204).send();
    } catch (error) {
      console.error("Failed to delete worker benefit:", error);
      res.status(500).json({ message: "Failed to delete worker benefit" });
    }
  });
};
