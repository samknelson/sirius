import type { Express } from "express";
import { z } from "zod";
import { storage } from "../../../../../server/storage";
import { insertTrustProviderSchema, type InsertTrustProvider } from "@shared/schema";
import { requireComponent } from "../../../../../server/modules/components";

export function registerTrustProvidersRoutes(
  app: Express,
  requireAuth: any,
  requirePermission: any,
  requireAccess: any
) {
  const trustProvidersComponent = requireComponent("trust.providers");
  const ledgerComponent = requireComponent("ledger");

  // GET /api/trust/providers - Get all trust providers (requires workers.view permission)
  app.get("/api/trust/providers", requireAuth, trustProvidersComponent, requirePermission("staff"), async (req, res) => {
    try {
      const providers = await storage.trustProviders.getAllTrustProviders();
      res.json(providers);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch trust providers" });
    }
  });

  // GET /api/trust/provider/:id - Get a specific trust provider (requires workers.view permission)
  app.get("/api/trust/provider/:id", requireAuth, trustProvidersComponent, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const provider = await storage.trustProviders.getTrustProvider(id);
      
      if (!provider) {
        res.status(404).json({ message: "Trust provider not found" });
        return;
      }
      
      res.json(provider);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch trust provider" });
    }
  });

  // POST /api/trust/providers - Create a new trust provider (requires workers.manage permission)
  app.post("/api/trust/providers", requireAuth, trustProvidersComponent, requirePermission("staff"), async (req, res) => {
    try {
      const parsed = insertTrustProviderSchema.safeParse(req.body);
      
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid trust provider data", errors: parsed.error.errors });
      }
      
      const provider = await storage.trustProviders.createTrustProvider(parsed.data);
      res.status(201).json(provider);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to create trust provider" });
    }
  });

  // PATCH /api/trust/provider/:id - Update a trust provider (requires workers.manage permission)
  app.patch("/api/trust/provider/:id", requireAuth, trustProvidersComponent, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      
      // Validate request body using partial insert schema
      const parsed = insertTrustProviderSchema.partial().safeParse(req.body);
      
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid trust provider data", errors: parsed.error.errors });
      }
      
      const updates = parsed.data;
      
      // Additional validation for name field if present
      if (updates.name !== undefined && !updates.name.trim()) {
        return res.status(400).json({ message: "Trust provider name cannot be empty" });
      }
      
      const updatedProvider = await storage.trustProviders.updateTrustProvider(id, updates);
      
      if (!updatedProvider) {
        res.status(404).json({ message: "Trust provider not found" });
        return;
      }
      
      res.json(updatedProvider);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to update trust provider" });
    }
  });

  // PATCH /api/trust/provider/:id/ledger-account - Set or clear the provider's linked ledger account
  app.patch("/api/trust/provider/:id/ledger-account", requireAuth, trustProvidersComponent, requirePermission("staff"), (req, res, next) => {
    // Clearing only changes provider-owned JSON; it must not need Ledger's
    // tables. Setting a link must pass the normal Ledger availability gate.
    if (req.body?.accountId != null) {
      return ledgerComponent(req, res, next);
    }
    next();
  }, async (req, res) => {
    try {
      const { id } = req.params;
      const parsed = z
        .object({ accountId: z.string().min(1).nullable(), name: z.string().min(1).optional() })
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid data", errors: parsed.error.errors });
      }
      if (parsed.data.name !== undefined && !parsed.data.name.trim()) {
        return res.status(400).json({ message: "Trust provider name cannot be empty" });
      }
      if (parsed.data.accountId) {
        const account = await storage.ledger.accounts.get(parsed.data.accountId);
        if (!account) {
          return res.status(400).json({ message: "Ledger account not found" });
        }
      }
      const updated = await storage.trustProviders.setLedgerAccountId(
        id,
        parsed.data.accountId,
        parsed.data.name?.trim(),
      );
      if (!updated) {
        return res.status(404).json({ message: "Trust provider not found" });
      }
      res.json(updated);
    } catch (error) {
      res.status(500).json({ message: "Failed to update provider ledger account" });
    }
  });

  // DELETE /api/trust/provider/:id - Delete a trust provider (requires workers.manage permission)
  app.delete("/api/trust/provider/:id", requireAuth, trustProvidersComponent, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const deleted = await storage.trustProviders.deleteTrustProvider(id);
      
      if (!deleted) {
        res.status(404).json({ message: "Trust provider not found" });
        return;
      }
      
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete trust provider" });
    }
  });

  // GET /api/trust/provider/:id/logs - Get all logs related to a trust provider (requires staff permission)
  app.get("/api/trust/provider/:id/logs", requireAuth, trustProvidersComponent, requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const { module, operation, startDate, endDate } = req.query;

      // Get the provider to ensure it exists
      const provider = await storage.trustProviders.getTrustProvider(id);
      if (!provider) {
        return res.status(404).json({ message: "Trust provider not found" });
      }

      const logs = await storage.logs.getLogsByHostEntityIds({
        hostEntityIds: [id],
        module: typeof module === 'string' ? module : undefined,
        operation: typeof operation === 'string' ? operation : undefined,
        startDate: typeof startDate === 'string' ? startDate : undefined,
        endDate: typeof endDate === 'string' ? endDate : undefined,
      });

      res.json(logs);
    } catch (error: any) {
      console.error("Failed to fetch trust provider logs:", error);
      res.status(500).json({ message: "Failed to fetch trust provider logs" });
    }
  });
}
