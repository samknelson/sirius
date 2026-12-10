import { getDatabaseError } from "@shared/utils/database-error";
import type { Express } from "express";
import { storage } from "../../storage";
import { createUnifiedOptionsStorage } from "../../storage/unified-options";
import { checkAccessInline, requireAccess } from "../../services/access-policy-evaluator";
import { getEffectiveUser } from "../masquerade";
import { ALTERNATE_TAX_ID, TaxIdentityReviewError } from "@shared/utils/worker-tax-identity";
import { isSystemWorkerIdType } from "@shared/worker-identity";
const SYSTEM_ID_REFUSAL = "This ID is maintained by the system (SSN handling) and cannot be added, edited or deleted here.";

const unifiedOptionsStorage = createUnifiedOptionsStorage();

async function canManageTaxIds(req: any): Promise<boolean> {
  const { dbUser } = await getEffectiveUser(req.session, req.user);
  return !!dbUser && (await storage.users.userHasPermission(dbUser.id, "admin")
    || await storage.users.userHasPermission(dbUser.id, "staff")
      && await storage.users.userHasPermission(dbUser.id, "workers.ssn"));
}

export function registerWorkerIdsRoutes(
  app: Express,
  requireAuth: any,
  requirePermission: any
) {
  // GET /api/workers/:workerId/ids - Get all IDs for a worker (requires worker.view policy: staff or worker with matching email)
  app.get("/api/workers/:workerId/ids", requireAccess('worker.view', req => req.params.workerId), async (req, res) => {
    try {
      const { workerId } = req.params;
      const sensitive = req.query.includeSensitive === "true";
      if (sensitive && !await canManageTaxIds(req)) return res.status(403).json({ message: "Staff and SSN access are required to manage Alternate Tax IDs." });
      const workerIds = await storage.workerIds.getWorkerIdsByWorkerId(workerId, sensitive);
      const staff = (await checkAccessInline(req, 'staff')).granted;
      if (!staff) {
        return res.json(workerIds.filter((row) => !isSystemWorkerIdType(row.typeId)));
      }
      // System rows name the employer whose upload reported the value.
      const employerNames = new Map<string, string | null>();
      const enriched = [];
      for (const row of workerIds) {
        const employerId = isSystemWorkerIdType(row.typeId) ? (row.data as { employerId?: string } | null)?.employerId : undefined;
        if (employerId && !employerNames.has(employerId)) {
          employerNames.set(employerId, (await storage.employers.getEmployer(employerId))?.name ?? null);
        }
        enriched.push(employerId ? { ...row, employerName: employerNames.get(employerId) ?? null } : row);
      }
      res.json(enriched);
    } catch (error) {
      console.error("Error fetching worker IDs:", error);
      res.status(500).json({ message: "Failed to fetch worker IDs" });
    }
  });

  // GET /api/worker-ids/:id - Get a specific worker ID (requires workers.view permission)
  app.get("/api/worker-ids/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const workerId = await storage.workerIds.getWorkerId(id, true);
      if (workerId?.typeId === ALTERNATE_TAX_ID && !await canManageTaxIds(req)) return res.status(403).json({ message: "SSN access is required." });
      
      if (!workerId) {
        res.status(404).json({ message: "Worker ID not found" });
        return;
      }
      
      res.json(workerId);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch worker ID" });
    }
  });

  // POST /api/workers/:workerId/ids - Create a new worker ID (requires workers.manage permission)
  app.post("/api/workers/:workerId/ids", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { workerId } = req.params;
      const { typeId, value } = req.body;
      if (typeId === ALTERNATE_TAX_ID && !await canManageTaxIds(req)) return res.status(403).json({ message: "SSN access is required." });
      
      if (!typeId || typeof typeId !== 'string' || !typeId.trim()) {
        return res.status(400).json({ message: "Type ID is required" });
      }
      
      if (!value || typeof value !== 'string' || !value.trim()) {
        return res.status(400).json({ message: "Value is required" });
      }
      
      if (isSystemWorkerIdType(typeId.trim())) {
        return res.status(403).json({ message: SYSTEM_ID_REFUSAL });
      }

      // Verify the worker exists
      const worker = await storage.workers.getWorker(workerId);
      if (!worker) {
        return res.status(404).json({ message: "Worker not found" });
      }
      
      // Verify the type exists
      const type = await unifiedOptionsStorage.get("worker-id-type", typeId);
      if (!type) {
        return res.status(404).json({ message: "Worker ID type not found" });
      }
      
      // Validate against regex if type has a validator
      if (type.validator) {
        try {
          const regex = new RegExp(type.validator);
          if (!regex.test(value.trim())) {
            return res.status(400).json({ 
              message: `Value does not match the required format for ${type.name}` 
            });
          }
        } catch (regexError) {
          // If regex is invalid, log but don't block the creation
          console.error(`Invalid regex pattern for type ${type.name}:`, regexError);
        }
      }
      
      const newWorkerId = await storage.workerIds.createWorkerId({
        workerId,
        typeId: typeId.trim(),
        value: value.trim(),
      });
      
      res.status(201).json(newWorkerId);
    } catch (error: any) {
      if (error instanceof TaxIdentityReviewError) return res.status(400).json({ message: error.message });
      console.error("Error creating worker ID");
      
      // Check for unique constraint violation
      if (getDatabaseError(error)?.code === '23505' && getDatabaseError(error)?.constraint === 'worker_ids_worker_id_type_id_unique') {
        return res.status(409).json({ message: "This worker already has an ID of this type. Edit or delete the existing ID first." });
      }
      if (getDatabaseError(error)?.code === '23505' && getDatabaseError(error)?.constraint === 'worker_ids_type_id_value_unique') {
        return res.status(409).json({ 
          message: "This ID value already exists for this type. Worker IDs must be unique." 
        });
      }
      
      res.status(500).json({ message: "Failed to create worker ID" });
    }
  });

  // PUT /api/worker-ids/:id - Update a worker ID (requires workers.manage permission)
  app.put("/api/worker-ids/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const { typeId, value } = req.body;
      const saved = await storage.workerIds.getWorkerId(id, true);
      if (!saved) {
        return res.status(404).json({ message: "Worker ID not found" });
      }
      if (isSystemWorkerIdType(saved.typeId) || (typeof typeId === "string" && isSystemWorkerIdType(typeId.trim()))) {
        return res.status(403).json({ message: SYSTEM_ID_REFUSAL });
      }
      if ((saved.typeId === ALTERNATE_TAX_ID || typeId === ALTERNATE_TAX_ID) && !await canManageTaxIds(req)) {
        return res.status(403).json({ message: "SSN access is required." });
      }
      
      const updates: any = {};
      
      if (typeId !== undefined) {
        if (typeof typeId !== 'string' || !typeId.trim()) {
          return res.status(400).json({ message: "Type ID must be a non-empty string" });
        }
        
        // Verify the type exists
        const type = await unifiedOptionsStorage.get("worker-id-type", typeId);
        if (!type) {
          return res.status(404).json({ message: "Worker ID type not found" });
        }
        
        updates.typeId = typeId.trim();
      }
      
      if (value !== undefined) {
        if (typeof value !== 'string' || !value.trim()) {
          return res.status(400).json({ message: "Value must be a non-empty string" });
        }
        
        // Get the worker ID to check its type
        const existingWorkerId = await storage.workerIds.getWorkerId(id, true);
        if (!existingWorkerId) {
          return res.status(404).json({ message: "Worker ID not found" });
        }
        
        // Determine which type to validate against
        const typeToValidate = typeId ? typeId.trim() : existingWorkerId.typeId;
        const type = await unifiedOptionsStorage.get("worker-id-type", typeToValidate);
        
        // Validate against regex if type has a validator
        if (type && type.validator) {
          try {
            const regex = new RegExp(type.validator);
            if (!regex.test(value.trim())) {
              return res.status(400).json({ 
                message: `Value does not match the required format for ${type.name}` 
              });
            }
          } catch (regexError) {
            console.error(`Invalid regex pattern for type ${type.name}:`, regexError);
          }
        }
        
        updates.value = value.trim();
      }
      
      const updatedWorkerId = await storage.workerIds.updateWorkerId(id, updates);
      
      if (!updatedWorkerId) {
        res.status(404).json({ message: "Worker ID not found" });
        return;
      }
      
      res.json(updatedWorkerId);
    } catch (error: any) {
      if (error instanceof TaxIdentityReviewError) return res.status(400).json({ message: error.message });
      console.error("Error updating worker ID");
      
      // Check for unique constraint violation
      if (getDatabaseError(error)?.code === '23505' && getDatabaseError(error)?.constraint === 'worker_ids_worker_id_type_id_unique') {
        return res.status(409).json({ message: "This worker already has an ID of this type. Edit or delete the existing ID first." });
      }
      if (getDatabaseError(error)?.code === '23505' && getDatabaseError(error)?.constraint === 'worker_ids_type_id_value_unique') {
        return res.status(409).json({ 
          message: "This ID value already exists for this type. Worker IDs must be unique." 
        });
      }
      
      res.status(500).json({ message: "Failed to update worker ID" });
    }
  });

  // DELETE /api/worker-ids/:id - Delete a worker ID (requires workers.manage permission)
  app.delete("/api/worker-ids/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const saved = await storage.workerIds.getWorkerId(id, true);
      if (saved && isSystemWorkerIdType(saved.typeId)) {
        return res.status(403).json({ message: SYSTEM_ID_REFUSAL });
      }
      if (saved?.typeId === ALTERNATE_TAX_ID && !await canManageTaxIds(req)) return res.status(403).json({ message: "SSN access is required." });
      const deleted = await storage.workerIds.deleteWorkerId(id);
      
      if (!deleted) {
        res.status(404).json({ message: "Worker ID not found" });
        return;
      }
      
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete worker ID" });
    }
  });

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

  app.get("/api/worker-id-types/show-on-lists", requireAuth, requirePermission("staff"), async (_req, res) => {
    try {
      const types = await storage.workerIds.getShowOnListsIdTypes();
      res.json(types);
    } catch (error) {
      console.error("Error fetching show-on-lists ID types:", error);
      res.status(500).json({ message: "Failed to fetch ID types" });
    }
  });

  app.post("/api/worker-ids/for-list", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { workerIds: workerIdsList } = req.body;
      if (!Array.isArray(workerIdsList)) {
        res.status(400).json({ message: "workerIds must be an array" });
        return;
      }
      if (workerIdsList.some((id: unknown) => typeof id !== "string" || !id.trim() || id.length > 255)) {
        return res.status(400).json({ message: "workerIds must contain nonempty IDs" });
      }
      const sanitized = [...new Set(workerIdsList as string[])];
      if (sanitized.length === 0) {
        res.json([]);
        return;
      }
      const results = await storage.workerIds.getWorkerIdsForListByWorkerIds(sanitized);
      res.json(results);
    } catch (error) {
      console.error("Error fetching worker IDs for list:", error);
      res.status(500).json({ message: "Failed to fetch worker IDs" });
    }
  });
}
