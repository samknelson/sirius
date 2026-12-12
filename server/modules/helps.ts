import type { Express, Request, Response } from "express";
import { IStorage } from "../storage";
import { insertHelpSchema } from "@shared/schema";
import { z } from "zod";
import {
  getAllSystemHelps,
  getSystemHelp,
  isSystemHelpId,
} from "../help/system";
import { extractWizardIdFromPath } from "../help/path-match";
import { resolvePageHelp } from "../help/resolver";
import { sanitizeHtml } from "@shared/utils/html";
import {
  HELP_AUDIENCE_PRECEDENCE,
  deriveHelpAudienceFromPermissions,
  isAudienceEligible,
  type HelpAudience,
  type HelpResolutionPreview,
  type LocalHelpSupplement,
} from "@shared/help";

type RequireAccess = (policy: any) => (req: Request, res: Response, next: () => void) => void;
type RequireAuth = (req: Request, res: Response, next: () => void) => void;

export interface HelpRouteDeps {
  resolveEffectiveAudience?: (req: Request) => Promise<HelpAudience>;
  resolveWizardContext?: (
    req: Request,
    wizardId: string,
  ) => Promise<{ wizardType: string | null; denied?: boolean }>;
  listWizardTypes?: () => string[];
}

const updateHelpSchema = insertHelpSchema.partial();

function sanitizeDetails<T extends { details?: string | null }>(data: T): T {
  if (typeof data.details === "string") {
    return { ...data, details: sanitizeHtml(data.details, "rich-document") };
  }
  return data;
}

function isHelpAudience(value: string): value is HelpAudience {
  return (HELP_AUDIENCE_PRECEDENCE as readonly string[]).includes(value);
}

export function registerHelpRoutes(
  app: Express,
  requireAuth: RequireAuth,
  requireAccess: RequireAccess,
  storage: IStorage,
  deps: HelpRouteDeps = {},
) {
  const adminOnly = requireAccess("admin");

  const resolveEffectiveAudience =
    deps.resolveEffectiveAudience ??
    (async (req: Request): Promise<HelpAudience> => {
      try {
        const { getEffectiveUser } = await import("./masquerade");
        const { dbUser } = await getEffectiveUser((req as any).session || {}, (req as any).user);
        if (!dbUser?.id) return "general";
        if (!storage.users?.getUserPermissions) return "general";
        const perms = await storage.users.getUserPermissions(dbUser.id);
        return deriveHelpAudienceFromPermissions(perms.map((p) => p.key));
      } catch {
        return "general";
      }
    });

  const resolveWizardContext =
    deps.resolveWizardContext ??
    (async (
      req: Request,
      wizardId: string,
    ): Promise<{ wizardType: string | null; denied?: boolean }> => {
      try {
        const { enforceWizardRecordAccess } = await import("../plugins/wizards/entity-access");
        const decision = await enforceWizardRecordAccess(wizardId, req);
        if (!decision.ok) {
          return { wizardType: null, denied: true };
        }
        const wizard = await storage.wizards?.getById?.(wizardId, true);
        if (!wizard) {
          return { wizardType: null, denied: true };
        }
        return { wizardType: wizard.type, denied: false };
      } catch {
        return { wizardType: null, denied: true };
      }
    });

  const listWizardTypes =
    deps.listWizardTypes ??
    ((): string[] => {
      try {
        // Synchronous lookup from already-populated wizard plugin registry.
        // Dynamic import is avoided so preview stays fast and side-effect-free.
        const types = new Set<string>();
        for (const entry of getAllSystemHelps()) {
          for (const t of entry.wizardTypes ?? []) types.add(t);
        }
        return [...types].sort();
      } catch {
        return [];
      }
    });

  app.get("/api/helps", requireAuth, async (req, res) => {
    try {
      const audience = await resolveEffectiveAudience(req);
      const systemEntries =
        audience === "admin"
          ? getAllSystemHelps()
          : getAllSystemHelps().filter((entry) => isAudienceEligible(entry.audiences, audience));
      const dbEntries = (await storage.helps.getAll()).map((h) => ({ ...h, source: "config" as const }));
      res.json([...systemEntries, ...dbEntries]);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch help entries" });
    }
  });

  // Lookup and preview must be registered before /:id so they aren't captured as an id.
  app.get("/api/helps/lookup", requireAuth, async (req, res) => {
    try {
      const path = typeof req.query.path === "string" ? req.query.path : "";
      if (!path.startsWith("/")) {
        return res.status(400).json({ message: "path query parameter is required and must start with /" });
      }
      const audience = await resolveEffectiveAudience(req);
      const wizardId = extractWizardIdFromPath(path);
      const wizardCtx = wizardId
        ? await resolveWizardContext(req, wizardId)
        : { wizardType: null, denied: false };

      const localMatches: LocalHelpSupplement[] = (
        await storage.helps.findMatchingForPath(path)
      ).map((h) => ({
        id: h.id,
        paths: h.paths,
        summary: h.summary,
        details: h.details ?? null,
        source: "config" as const,
      }));

      const { resolved } = resolvePageHelp({
        path,
        audience,
        context: {
          wizardType: wizardCtx.wizardType,
          wizardAccessDenied: wizardCtx.denied,
        },
        systemEntries: getAllSystemHelps() as any,
        localEntries: localMatches,
      });

      res.json(resolved);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to look up help entries" });
    }
  });

  // Admin-only read-only resolution preview. Never accesses or reveals real wizard records.
  app.get("/api/helps/preview", requireAuth, adminOnly, async (req, res) => {
    try {
      const path = typeof req.query.path === "string" ? req.query.path.trim() : "";
      if (!path.startsWith("/")) {
        return res.status(400).json({ message: "path query parameter is required and must start with /" });
      }
      const rawAudience = typeof req.query.audience === "string" ? req.query.audience.trim() : "admin";
      if (!isHelpAudience(rawAudience)) {
        return res.status(400).json({
          message: `audience must be one of: ${HELP_AUDIENCE_PRECEDENCE.join(", ")}`,
        });
      }
      const rawWizardType =
        typeof req.query.wizardType === "string" && req.query.wizardType.trim().length > 0
          ? req.query.wizardType.trim()
          : null;

      const localMatches: LocalHelpSupplement[] = (
        await storage.helps.findMatchingForPath(path)
      ).map((h) => ({
        id: h.id,
        paths: h.paths,
        summary: h.summary,
        details: h.details ?? null,
        source: "config" as const,
      }));

      const { resolved, competing } = resolvePageHelp({
        path,
        audience: rawAudience,
        context: { wizardType: rawWizardType },
        systemEntries: getAllSystemHelps() as any,
        localEntries: localMatches,
        previewMode: true,
      });

      let availableWizardTypes = listWizardTypes();
      try {
        const { wizardPluginRegistry } = await import("../plugins/wizards/registry");
        const fromRegistry = wizardPluginRegistry.list().map((p) => p.id);
        availableWizardTypes = [...new Set([...availableWizardTypes, ...fromRegistry])].sort();
      } catch {
        // Fallback to wizard types declared in help entries when registry isn't booted.
      }

      const preview: HelpResolutionPreview = {
        path,
        audience: rawAudience,
        wizardType: rawWizardType,
        resolved,
        competing,
        localMatches,
        availableWizardTypes,
      };
      res.json(preview);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to preview help resolution" });
    }
  });

  app.get("/api/helps/:id", requireAuth, async (req, res) => {
    try {
      if (isSystemHelpId(req.params.id)) {
        const systemHelp = getSystemHelp(req.params.id);
        if (!systemHelp) return res.status(404).json({ message: "Help entry not found" });
        const audience = await resolveEffectiveAudience(req);
        if (audience !== "admin" && !isAudienceEligible(systemHelp.audiences, audience)) {
          return res.status(403).json({ message: "Access denied" });
        }
        return res.json(systemHelp);
      }
      const help = await storage.helps.get(req.params.id);
      if (!help) return res.status(404).json({ message: "Help entry not found" });
      res.json(help);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch help entry" });
    }
  });

  app.post("/api/helps", requireAuth, adminOnly, async (req, res) => {
    try {
      const validated = sanitizeDetails(insertHelpSchema.parse(req.body));
      res.status(201).json(await storage.helps.create(validated));
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      res.status(500).json({ message: error.message || "Failed to create help entry" });
    }
  });

  app.put("/api/helps/:id", requireAuth, adminOnly, async (req, res) => {
    try {
      if (isSystemHelpId(req.params.id)) {
        return res.status(403).json({ message: "System help entries are built into the application and cannot be edited." });
      }
      const validated = sanitizeDetails(updateHelpSchema.parse(req.body));
      const updated = await storage.helps.update(req.params.id, validated);
      if (!updated) return res.status(404).json({ message: "Help entry not found" });
      res.json(updated);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      res.status(500).json({ message: error.message || "Failed to update help entry" });
    }
  });

  app.delete("/api/helps/:id", requireAuth, adminOnly, async (req, res) => {
    try {
      if (isSystemHelpId(req.params.id)) {
        return res.status(403).json({ message: "System help entries are built into the application and cannot be deleted." });
      }
      const deleted = await storage.helps.delete(req.params.id);
      if (!deleted) return res.status(404).json({ message: "Help entry not found" });
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to delete help entry" });
    }
  });
}
