import { getDatabaseError } from "@shared/utils/database-error";
import type { Express } from "express";
import type { WorkerHoursStorage } from "../storage/worker-hours";
import type { LedgerStorage } from "../storage/ledger";
import {
  parseTransactionViewFilters,
  applyViewFiltersInMemory,
  sendTransactionsCsvFromRows,
} from "./ledger/transaction-query";

export function registerWorkerHoursRoutes(
  app: Express,
  requireAuth: any,
  requirePermission: any,
  requireAccess: any,
  workerHoursStorage: WorkerHoursStorage,
  ledgerStorage: LedgerStorage
) {
  // GET /api/workers/:workerId/hours - Get hours for a worker with optional view parameter
  app.get("/api/workers/:workerId/hours", requireAuth, requireAccess('worker.view', (req: any) => req.params.workerId), async (req, res) => {
    try {
      const { workerId } = req.params;
      const view = (req.query.view as string) || 'daily';
      
      let hours;
      switch (view) {
        case 'current':
          hours = await workerHoursStorage.getWorkerHoursCurrent(workerId);
          break;
        case 'history':
          hours = await workerHoursStorage.getWorkerHoursHistory(workerId);
          break;
        case 'monthly':
          hours = await workerHoursStorage.getWorkerHoursMonthly(workerId);
          break;
        case 'daily':
        default:
          hours = await workerHoursStorage.getWorkerHours(workerId);
          break;
      }
      
      res.json(hours);
    } catch (error) {
      console.error("Failed to fetch worker hours:", error);
      res.status(500).json({ message: "Failed to fetch worker hours" });
    }
  });

  // POST /api/workers/:workerId/hours - Create a new hours entry for a worker
  app.post("/api/workers/:workerId/hours", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { workerId } = req.params;
      const { month, year, day, employerId, employmentStatusId, hours, home } = req.body;

      if (!month || !year || !day || !employerId || !employmentStatusId) {
        return res.status(400).json({ message: "Month, year, day, employer ID, and employment status ID are required" });
      }

      const result = await workerHoursStorage.createWorkerHours({
        workerId,
        month,
        year,
        day,
        employerId,
        employmentStatusId,
        hours: hours ?? null,
        home: home ?? false,
      });

      res.status(201).json({
        ...result.data,
        ledgerNotifications: result.notifications || [],
      });
    } catch (error: any) {
      console.error("Failed to create worker hours:", error);
      if (error.message?.includes("duplicate key") || getDatabaseError(error)?.code === "23505") {
        return res.status(409).json({ message: "Hours entry already exists for this worker, employer, and date" });
      }
      res.status(500).json({ message: "Failed to create worker hours" });
    }
  });

  // GET /api/worker-hours/:id - Get a single worker hours entry
  app.get("/api/worker-hours/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const hoursEntry = await workerHoursStorage.getWorkerHoursById(id);

      if (!hoursEntry) {
        return res.status(404).json({ message: "Hours entry not found" });
      }

      res.json(hoursEntry);
    } catch (error) {
      console.error("Failed to fetch hours entry:", error);
      res.status(500).json({ message: "Failed to fetch hours entry" });
    }
  });

  // PATCH /api/worker-hours/:id - Update a worker hours entry
  app.patch("/api/worker-hours/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const { year, month, day, employerId, employmentStatusId, hours, home, jobTitle } = req.body;

      const result = await workerHoursStorage.updateWorkerHours(id, {
        year,
        month,
        day,
        employerId,
        employmentStatusId,
        hours,
        home,
        jobTitle,
      });

      if (!result) {
        return res.status(404).json({ message: "Worker hours entry not found" });
      }

      res.json({
        ...result.data,
        ledgerNotifications: result.notifications || [],
      });
    } catch (error: any) {
      console.error("Failed to update worker hours:", error);
      if (error.message?.includes("duplicate key") || getDatabaseError(error)?.code === "23505") {
        return res.status(409).json({ message: "Hours entry already exists for this worker, employer, and date" });
      }
      res.status(500).json({ message: "Failed to update worker hours" });
    }
  });

  // DELETE /api/worker-hours/:id - Delete a worker hours entry
  app.delete("/api/worker-hours/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const result = await workerHoursStorage.deleteWorkerHours(id);

      if (!result.success) {
        return res.status(404).json({ message: "Worker hours entry not found" });
      }

      if (result.notifications && result.notifications.length > 0) {
        res.json({ ledgerNotifications: result.notifications });
      } else {
        res.status(204).send();
      }
    } catch (error) {
      console.error("Failed to delete worker hours:", error);
      res.status(500).json({ message: "Failed to delete worker hours" });
    }
  });

  // GET /api/worker-hours/:id/transactions - Get ledger entries for an hours entry (paginated)
  app.get("/api/worker-hours/:id/transactions", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
      const offset = parseInt(req.query.offset as string) || 0;
      
      const hoursEntry = await workerHoursStorage.getWorkerHoursById(id);
      
      if (!hoursEntry) {
        return res.json({ data: [], total: 0 });
      }
      
      const newFormatTransactions = await ledgerStorage.entries.getTransactions({
        referenceType: "hour",
        referenceId: id,
      });
      
      const compositeReferenceId = `${hoursEntry.workerId}:${hoursEntry.employerId}:${hoursEntry.year}:${hoursEntry.month}`;
      const legacyTransactions = await ledgerStorage.entries.getTransactions({
        referenceType: "hour",
        referenceId: compositeReferenceId,
      });
      
      const hoursTypeTransactions = await ledgerStorage.entries.getTransactions({
        referenceType: "hours",
        referenceId: id,
      });

      // BAO manual edits post correcting entries with reference type
      // "hour_adjustment" and the same hours-entry ID.
      const adjustmentTransactions = await ledgerStorage.entries.getTransactions({
        referenceType: "hour_adjustment",
        referenceId: id,
      });

      const allTransactions = [
        ...newFormatTransactions,
        ...legacyTransactions,
        ...hoursTypeTransactions,
        ...adjustmentTransactions,
      ];
      const uniqueTransactions = allTransactions.filter((tx, index, self) => 
        index === self.findIndex(t => t.id === tx.id)
      );
      
      // Sort by date descending
      uniqueTransactions.sort((a, b) => {
        const dateA = a.date ? new Date(a.date).getTime() : 0;
        const dateB = b.date ? new Date(b.date).getTime() : 0;
        return dateB - dateA;
      });

      // Apply the shared view filters in memory (this route merges multiple
      // small result sets, so there is no single storage query to filter).
      const filtered = applyViewFiltersInMemory(uniqueTransactions, parseTransactionViewFilters(req));

      if (req.query.format === 'csv') {
        sendTransactionsCsvFromRows(req, res, filtered, "hours-transactions");
        return;
      }

      // Apply pagination in memory since this merges multiple sources
      const total = filtered.length;
      const paginatedData = filtered.slice(offset, offset + limit);
      // Options come from the whole (unfiltered) scope, not the current page.
      const entityTypes = Array.from(new Set(uniqueTransactions.map(t => t.entityType))).sort();

      res.json({ data: paginatedData, total, entityTypes });
    } catch (error) {
      console.error("Failed to fetch hours transactions:", error);
      res.status(500).json({ message: "Failed to fetch hours transactions" });
    }
  });
}
