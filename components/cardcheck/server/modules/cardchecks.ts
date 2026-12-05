import type { Express } from "express";
import { storage } from "../../../../server/storage";
import { insertCardcheckSchema } from "@shared/schema";
import { requireComponent } from "../../../../server/modules/components";

export function registerCardchecksRoutes(
  app: Express,
  requireAuth: any,
  requirePermission: any,
  requireAccess: any
) {
  const cardcheckComponent = requireComponent("cardcheck");

  // GET /api/workers/:workerId/cardchecks - Get cardchecks for a worker (worker.view policy)
  app.get("/api/workers/:workerId/cardchecks", requireAuth, cardcheckComponent, requireAccess('worker.view', (req: any) => req.params.workerId), async (req, res) => {
    try {
      const { workerId } = req.params;
      const cardchecks = await storage.cardchecks.getCardchecksByWorkerId(workerId);
      res.json(cardchecks);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch cardchecks" });
    }
  });

  // GET /api/cardcheck/:id - Get specific cardcheck (cardcheck.view policy)
  app.get("/api/cardcheck/:id", requireAuth, cardcheckComponent, requireAccess('cardcheck.view', (req: any) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const cardcheck = await storage.cardchecks.getCardcheckById(id);
      
      if (!cardcheck) {
        res.status(404).json({ message: "Cardcheck not found" });
        return;
      }
      
      res.json(cardcheck);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch cardcheck" });
    }
  });

  app.post("/api/workers/:workerId/cardchecks", requireAuth, cardcheckComponent, requireAccess('worker.edit', (req: any) => req.params.workerId), async (req, res) => {
    try {
      const { workerId } = req.params;
      
      // Get the worker to copy bargainingUnitId
      const worker = await storage.workers.getWorker(workerId);
      if (!worker) {
        return res.status(404).json({ message: "Worker not found" });
      }
      
      // Copy bargainingUnitId from worker when creating cardcheck
      const data = { 
        ...req.body, 
        workerId,
        bargainingUnitId: worker.bargainingUnitId || null
      };
      const parsed = insertCardcheckSchema.safeParse(data);
      
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid cardcheck data", errors: parsed.error.errors });
      }
      
      const cardcheck = await storage.cardchecks.createCardcheck(parsed.data);
      res.status(201).json(cardcheck);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to create cardcheck" });
    }
  });

  app.patch("/api/cardcheck/:id", requireAuth, cardcheckComponent, requireAccess('cardcheck.edit', (req: any) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      
      const existing = await storage.cardchecks.getCardcheckById(id);
      if (!existing) {
        res.status(404).json({ message: "Cardcheck not found" });
        return;
      }
      
      if (existing.status === "revoked") {
        return res.status(400).json({ message: "Cannot modify a revoked cardcheck. Revoked cardchecks are permanently locked." });
      }
      
      if (req.body.status === "revoked") {
        const user = req.user as any;
        const session = req.session as any;
        const { getEffectiveUser } = await import("../../../../server/modules/masquerade");
        const { dbUser } = await getEffectiveUser(session, user);
        if (dbUser) {
          const isStaff = await storage.users.userHasPermission(dbUser.id, "staff");
          if (!isStaff) {
            const def = await storage.cardcheckDefinitions.getCardcheckDefinitionById(existing.cardcheckDefinitionId);
            const revokeRoles: string[] = (def?.data as any)?.revokeRoles || ["staff"];
            if (!revokeRoles.includes("worker")) {
              return res.status(403).json({ message: "You do not have permission to revoke this card check." });
            }
            const contact = dbUser.email ? await storage.contacts.getContactByEmail(dbUser.email) : null;
            const workerRecord = contact ? await storage.workers.getWorkerByContactId(contact.id) : null;
            if (!workerRecord || workerRecord.id !== existing.workerId) {
              return res.status(403).json({ message: "You can only revoke your own card check." });
            }
          }
        }
      }

      const body = { ...req.body };
      if (body.signedDate && typeof body.signedDate === "string") {
        body.signedDate = new Date(body.signedDate);
      }
      
      const parsed = insertCardcheckSchema.partial().safeParse(body);
      
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid cardcheck data", errors: parsed.error.errors });
      }
      
      const updatedCardcheck = await storage.cardchecks.updateCardcheck(id, parsed.data);
      
      if (!updatedCardcheck) {
        res.status(404).json({ message: "Cardcheck not found" });
        return;
      }

      res.json(updatedCardcheck);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to update cardcheck" });
    }
  });

  app.delete("/api/cardcheck/:id", requireAuth, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      
      const deleted = await storage.cardchecks.deleteCardcheck(id);
      
      if (!deleted) {
        res.status(404).json({ message: "Cardcheck not found" });
        return;
      }
      
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ message: "Failed to delete cardcheck" });
    }
  });

  app.get("/api/cardchecks/status-summary", requireAuth, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const summary = await storage.cardchecks.getCardcheckStatusSummary();
      res.json(summary);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch cardcheck status summary" });
    }
  });

  // POST /api/cardcheck/:id/sign - Sign a cardcheck (cardcheck.edit policy)
  app.post("/api/cardcheck/:id/sign", requireAuth, cardcheckComponent, requireAccess('cardcheck.edit', (req: any) => req.params.id), async (req, res) => {
    try {
      const { id: cardcheckId } = req.params;
      const user = req.user as any;
      
      // Look up user via resolveDbUser helper
      const { resolveDbUser } = await import("../../../../server/auth/helpers");
      const dbUser = await resolveDbUser(user, user?.claims?.sub);
      if (!dbUser) {
        return res.status(401).json({ message: "User not found" });
      }

      // Verify the user still exists in the database (session cache may be stale)
      const verifiedUser = await storage.users.getUser(dbUser.id);
      if (!verifiedUser) {
        // PII triage: userId identifies the stale session; email stays out of logs.
        console.warn(`Stale session detected: user ${dbUser.id} no longer exists in users table`);
        return res.status(401).json({ message: "Your user session is stale. Please log out and log back in." });
      }

      const existingCardcheck = await storage.cardchecks.getCardcheckById(cardcheckId);
      if (!existingCardcheck) {
        return res.status(404).json({ message: "Cardcheck not found" });
      }

      if (existingCardcheck.status === "signed") {
        return res.status(400).json({ message: "Cardcheck is already signed" });
      }

      if (existingCardcheck.status === "revoked") {
        return res.status(400).json({ message: "Cannot sign a revoked cardcheck" });
      }

      const { docRender, esigData, signatureType, docType = "cardcheck", rate } = req.body;

      if (typeof docRender !== "string" || !esigData || typeof esigData !== "object") {
        return res.status(400).json({ message: "Missing required signing data" });
      }

      const signatureValue = typeof esigData.value === "string" ? esigData.value.trim() : "";
      const validSignature =
        (signatureType === "typed" && esigData.type === "typed" && signatureValue.length > 0) ||
        (signatureType === "canvas" && esigData.type === "canvas" &&
          /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/.test(signatureValue)) ||
        (signatureType === "upload" && esigData.type === "upload" && signatureValue.length > 0);
      if (!validSignature) {
        return res.status(400).json({ message: "Missing or invalid signature data" });
      }

      // Extract fileId from esigData if signing with uploaded document
      const fileId = signatureType === "upload" && esigData?.value ? esigData.value : undefined;

      const result = await storage.cardchecks.signCardcheck({
        cardcheckId,
        userId: verifiedUser.id,
        docRender,
        docType,
        esigData,
        signatureType,
        fileId,
        rate: rate !== undefined ? Number(rate) : undefined,
      });

      res.json(result);
    } catch (error: any) {
      console.error("Failed to sign cardcheck:", error);
      res.status(500).json({ message: "Failed to sign cardcheck" });
    }
  });

  app.post("/api/cardchecks/bulk-revoke", requireAuth, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const { cardcheckIds } = req.body;
      if (!Array.isArray(cardcheckIds) || cardcheckIds.length === 0) {
        return res.status(400).json({ message: "cardcheckIds must be a non-empty array" });
      }
      const uniqueIds = [...new Set(cardcheckIds.filter((id: unknown) => typeof id === "string"))];
      if (uniqueIds.length === 0) {
        return res.status(400).json({ message: "No valid card check IDs provided" });
      }
      if (uniqueIds.length > 500) {
        return res.status(400).json({ message: "Cannot revoke more than 500 card checks at once" });
      }

      let revoked = 0;
      let skipped = 0;
      const errors: string[] = [];

      for (const id of uniqueIds) {
        try {
          const existing = await storage.cardchecks.getCardcheckById(id);
          if (!existing) {
            errors.push(`Card check ${id} not found`);
            continue;
          }
          if (existing.status === "revoked") {
            skipped++;
            continue;
          }
          await storage.cardchecks.updateCardcheck(id, { status: "revoked" });
          revoked++;

        } catch (err: any) {
          errors.push(`Failed to revoke ${id}: ${err.message}`);
        }
      }

      res.json({ revoked, skipped, errors });
    } catch (error: any) {
      console.error("Failed to bulk revoke cardchecks:", error);
      res.status(500).json({ message: "Failed to bulk revoke cardchecks" });
    }
  });

  // GET /api/reports/cardchecks - Get cardcheck report with filters
  app.get("/api/reports/cardchecks", requireAuth, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const { signedDateFrom, signedDateTo, hasPreviousCardcheck, status, bargainingUnitId, definitionId } = req.query;
      
      const filters: any = {};
      
      if (signedDateFrom && typeof signedDateFrom === 'string') {
        filters.signedDateFrom = signedDateFrom;
      }
      
      if (signedDateTo && typeof signedDateTo === 'string') {
        filters.signedDateTo = signedDateTo;
      }
      
      if (hasPreviousCardcheck !== undefined && hasPreviousCardcheck !== '') {
        filters.hasPreviousCardcheck = hasPreviousCardcheck === 'true';
      }
      
      if (status && typeof status === 'string' && ['pending', 'signed', 'revoked'].includes(status)) {
        filters.status = status as 'pending' | 'signed' | 'revoked';
      }
      
      if (bargainingUnitId && typeof bargainingUnitId === 'string') {
        filters.bargainingUnitId = bargainingUnitId;
      }
      
      if (definitionId && typeof definitionId === 'string') {
        filters.definitionId = definitionId;
      }
      
      const report = await storage.cardchecks.getCardcheckReport(filters);
      res.json(report);
    } catch (error: any) {
      console.error("Failed to fetch cardcheck report:", error);
      res.status(500).json({ message: "Failed to fetch cardcheck report" });
    }
  });
}
