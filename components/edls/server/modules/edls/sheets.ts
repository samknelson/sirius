import { getDatabaseError } from "@shared/utils/database-error";
import type { Express, Response } from "express";
import { EdlsWorkerQueryUnavailableError } from "../../storage/edls/worker-query-plan";
import type { EdlsSheetsFilterOptions } from "../../storage/edls/sheets";
import { storage } from "../../../../../server/storage";
import { insertEdlsSheetsSchema, insertEdlsCrewsSchema, edlsSheetStatusEnum, updateAssignmentExtraSchema, type InsertEdlsCrew } from "@shared/schema";
import { requireAccess } from "../../../../../server/services/access-policy-evaluator";
import { requireComponent } from "../../../../../server/modules/components";
import { z } from "zod";
import { getSupervisorContext, validateSupervisorForSave, getEdlsSettings } from "./supervisor-context";
import { isComponentEnabledSync } from "../../../../../server/services/component/cache";
import { getEffectiveUser } from "../../../../../server/modules/masquerade";
import { calendarDateSchema } from "@shared/calendar-date";
import { EDLS_SHEET_NOTES_CONTEXT, getSheetUnlockReasonConfig } from "../../notes";
import { getEntityNoteContext } from "../../../../../server/services/entity-notes/registry";
import { cleanUpNotesForDeletedRecord } from "../../../../../server/services/entity-notes/delete-cleanup";
import { sheetCsvHeader, sheetCsvLine, sheetCsvRow } from "./sheets-csv";

const crewInputSchema = insertEdlsCrewsSchema.omit({ sheetId: true });

// Blank sheet bounds have always meant "no bound"; other supplied values
// must be scalar calendar dates before they reach storage.
const optionalSheetDateSchema = z.union([z.literal(""), calendarDateSchema]).optional();
const sheetDateFiltersSchema = z.object({
  dateFrom: optionalSheetDateSchema,
  dateTo: optionalSheetDateSchema,
});

/**
 * Ordinary HTTP saves accept only these sheet fields. Status, notification
 * settings and application-managed JSON belong to their dedicated actions.
 * Keep the trusted storage schema intact for imports and copies, and reject
 * unknown fields rather than silently accepting mixed ordinary/action payloads.
 */
const ordinarySheetSchema = insertEdlsSheetsSchema.pick({
  departmentId: true,
  title: true,
  ymd: true,
  workerCount: true,
  supervisor: true,
  assignee: true,
  jobGroupId: true,
  facilityId: true,
  showStatusId: true,
  notes: true,
}).strict();

const sheetWithCrewsSchema = ordinarySheetSchema.extend({
  crews: z.array(crewInputSchema).min(1, "At least one crew is required"),
});

const updateSheetWithCrewsSchema = ordinarySheetSchema.partial().extend({
  crews: z.array(crewInputSchema.extend({ id: z.string().optional() })).optional(),
});

type ParsedSheetFiltersResult =
  | { ok: true; filters: EdlsSheetsFilterOptions }
  | { ok: false; status: number; body: Record<string, unknown> };

function parseSheetListFilters(query: Record<string, unknown>): ParsedSheetFiltersResult {
  const {
    employerId,
    status,
    jobGroupId,
    facilityId,
    showStatusId,
    departmentId,
    supervisorId,
    title,
    changedSince,
  } = query;

  if (supervisorId !== undefined && typeof supervisorId !== "string") {
    return { ok: false, status: 400, body: { message: "supervisorId must be a single user ID" } };
  }

  const dates = sheetDateFiltersSchema.safeParse(query);
  if (!dates.success) {
    return {
      ok: false,
      status: 400,
      body: {
        message: "dateFrom and dateTo must be valid calendar dates (YYYY-MM-DD)",
        details: dates.error.errors,
      },
    };
  }

  // "Changed on or after" — an ISO timestamp. Reject an unparseable value
  // rather than silently listing everything.
  let changedSinceDate: Date | undefined;
  if (typeof changedSince === "string" && changedSince !== "") {
    changedSinceDate = new Date(changedSince);
    if (Number.isNaN(changedSinceDate.getTime())) {
      return { ok: false, status: 400, body: { message: "changedSince must be a valid ISO timestamp" } };
    }
  }

  return {
    ok: true,
    filters: {
      employerId: employerId as string | undefined,
      dateFrom: dates.data.dateFrom,
      dateTo: dates.data.dateTo,
      status: status as string | undefined,
      jobGroupId: jobGroupId as string | undefined,
      facilityId: facilityId as string | undefined,
      showStatusId: showStatusId as string | undefined,
      departmentId: departmentId as string | undefined,
      supervisorId: typeof supervisorId === "string" ? supervisorId.trim() || undefined : undefined,
      // A blank or whitespace-only title narrows nothing; treat it as absent
      // rather than matching every sheet against '%%'.
      title: typeof title === "string" && title.trim() !== "" ? title.trim() : undefined,
      changedSince: changedSinceDate,
    },
  };
}

function buildSheetsExportFilename(filters: EdlsSheetsFilterOptions): string {
  if (filters.dateFrom && filters.dateFrom === filters.dateTo) {
    return `edls-sheets-${filters.dateFrom}.csv`;
  }
  if (filters.dateFrom && filters.dateTo) {
    return `edls-sheets-${filters.dateFrom}-to-${filters.dateTo}.csv`;
  }
  if (filters.dateFrom) {
    return `edls-sheets-from-${filters.dateFrom}.csv`;
  }
  if (filters.dateTo) {
    return `edls-sheets-to-${filters.dateTo}.csv`;
  }
  return "edls-sheets.csv";
}

async function writeChunk(res: Response, chunk: string): Promise<void> {
  if (res.destroyed) throw new Error("Download disconnected");
  if (res.write(chunk)) return;
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      res.off("drain", drain);
      res.off("close", close);
      res.off("error", error);
    };
    const drain = () => { cleanup(); resolve(); };
    const close = () => { cleanup(); reject(new Error("Download disconnected")); };
    const error = (err: Error) => { cleanup(); reject(err); };
    res.once("drain", drain).once("close", close).once("error", error);
  });
}

export function registerEdlsSheetsRoutes(
  app: Express,
  requireAuth: any,
  requirePermission: any
) {
  const edlsComponent = requireComponent("edls");

  app.get("/api/edls/sheets", requireAuth, edlsComponent, requireAccess('edls.any'), async (req, res) => {
    try {
      const page = parseInt(req.query.page as string) || 0;
      const limit = Math.min(parseInt(req.query.limit as string) || 100, 100);

      const parsed = parseSheetListFilters(req.query as Record<string, unknown>);
      if (!parsed.ok) {
        res.status(parsed.status).json(parsed.body);
        return;
      }

      const result = await storage.edlsSheets.getPaginated(page, limit, parsed.filters);
      res.json(result);
    } catch (error) {
      console.error("Failed to fetch EDLS sheets:", error);
      res.status(500).json({ message: "Failed to fetch sheets" });
    }
  });

  app.get("/api/edls/sheets/export", requireAuth, edlsComponent, requireAccess('edls.any'), async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    try {
      const parsed = parseSheetListFilters(req.query as Record<string, unknown>);
      if (!parsed.ok) {
        res.status(parsed.status).json(parsed.body);
        return;
      }

      res.type("text/csv");
      res.attachment(buildSheetsExportFilename(parsed.filters));
      await writeChunk(res, sheetCsvLine(sheetCsvHeader));
      await storage.edlsSheets.exportMatching(parsed.filters, async rows => {
        await writeChunk(res, rows.map(sheetCsvRow).join(""));
      });
      res.end();
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      console.error("Failed to export EDLS sheets:", error);
      res.status(500).json({ message: "Failed to export sheets" });
    }
  });

  app.get("/api/edls/sheets/:id", requireAuth, edlsComponent, requireAccess('edls.sheet.view', req => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const sheet = await storage.edlsSheets.getWithRelations(id);

      if (!sheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }

      const crews = await storage.edlsCrews.getBySheetId(id);

      res.json({ ...sheet, crews });
    } catch (error) {
      console.error("Failed to fetch EDLS sheet:", error);
      res.status(500).json({ message: "Failed to fetch sheet" });
    }
  });

  app.get("/api/edls/sheets/:id/available-workers", requireAuth, edlsComponent, requireAccess('edls.sheet.view', req => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const { ratingId } = req.query;
      const sheet = await storage.edlsSheets.get(id);

      if (!sheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }

      // Get the employer to extract industryId for member status grouping
      const employer = await storage.employers.getEmployer(sheet.employerId);
      const industryId = employer?.industryId ?? null;

      // Return all EDLS-active workers (worker_edls.active = true) with assignment status indicators
      // Workers are grouped by member status (for the sheet employer's industry) and optionally filtered/sorted by rating
      const workers = await storage.edlsAssignments.getAvailableWorkersForSheet(
        sheet.ymd,
        industryId,
        typeof ratingId === 'string' ? ratingId : undefined
      );
      res.json(workers);
    } catch (error) {
      console.error("Failed to fetch available workers:", error);
      if (error instanceof EdlsWorkerQueryUnavailableError) return res.status(400).json({ message: error.message });
      res.status(500).json({ message: "Failed to fetch available workers" });
    }
  });

  app.get("/api/edls/sheets/:id/workers/:workerId/assignment-details", requireAuth, edlsComponent, requireAccess('edls.sheet.view', req => req.params.id), async (req, res) => {
    try {
      const { id, workerId } = req.params;
      const sheet = await storage.edlsSheets.get(id);

      if (!sheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }

      const details = await storage.edlsAssignments.getWorkerAssignmentDetails(workerId, sheet.ymd);

      if (!details) {
        res.status(404).json({ message: "Worker not found" });
        return;
      }

      res.json(details);
    } catch (error) {
      console.error("Failed to fetch worker assignment details:", error);
      res.status(500).json({ message: "Failed to fetch worker assignment details" });
    }
  });

  app.get("/api/edls/job-group-options", requireAuth, edlsComponent, requireAccess('edls.any'), async (req, res) => {
    try {
      const { date } = req.query;
      if (!date || typeof date !== 'string') {
        res.status(400).json({ message: "date query parameter is required (YYYY-MM-DD)" });
        return;
      }
      if (!calendarDateSchema.safeParse(date).success) {
        res.status(400).json({ message: "date must be a valid calendar date (YYYY-MM-DD)" });
        return;
      }
      if (!isComponentEnabledSync("dispatch.job_group")) {
        res.json([]);
        return;
      }
      const results = await storage.dispatchJobGroups.getActiveOnDate(date);
      res.json(results);
    } catch (error) {
      console.error("Failed to fetch job group options:", error);
      res.status(500).json({ message: "Failed to fetch job group options" });
    }
  });

  app.get("/api/edls/supervisor-context", requireAuth, edlsComponent, async (req, res) => {
    try {
      const user = (req as any).user;
      const session = req.session as any;
      const { dbUser } = await getEffectiveUser(session, user);

      if (!dbUser) {
        res.status(401).json({ message: "User not found" });
        return;
      }

      const sheetId = req.query.sheetId as string | undefined;
      const context = await getSupervisorContext(dbUser.id, sheetId);

      res.json(context);
    } catch (error) {
      console.error("Failed to fetch supervisor context:", error);
      res.status(500).json({ message: "Failed to fetch supervisor context" });
    }
  });

  app.post("/api/edls/sheets", requireAuth, edlsComponent, requireAccess('edls.sheet.create'), async (req, res) => {
    try {
      const parsed = sheetWithCrewsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ message: "Invalid request body", errors: parsed.error.flatten() });
        return;
      }

      const user = (req as any).user;
      const session = req.session as any;
      const { dbUser } = await getEffectiveUser(session, user);

      if (!dbUser) {
        res.status(401).json({ message: "User not found" });
        return;
      }

      const edlsSettings = await getEdlsSettings();
      if (!edlsSettings.employer) {
        res.status(400).json({ message: "No employer configured in EDLS settings. Please configure an employer in EDLS Settings before creating sheets." });
        return;
      }

      const employer = await storage.employers.getEmployer(edlsSettings.employer);
      if (!employer) {
        res.status(400).json({ message: "Configured employer not found. Please update EDLS Settings with a valid employer." });
        return;
      }
      
      const { crews, ...sheetData } = parsed.data;

      const supervisorContext = await getSupervisorContext(dbUser.id);
      const supervisorValidation = validateSupervisorForSave(
        supervisorContext,
        sheetData.supervisor || null,
        dbUser.id
      );

      if (!supervisorValidation.valid) {
        res.status(403).json({ message: supervisorValidation.error });
        return;
      }

      const finalSheetData = {
        ...sheetData,
        status: "draft" as const,
        employerId: edlsSettings.employer,
        supervisor: supervisorValidation.supervisorId,
        assignee: sheetData.assignee || supervisorValidation.supervisorId,
        jobGroupId: sheetData.jobGroupId || null,
        facilityId: sheetData.facilityId || null,
        showStatusId: sheetData.showStatusId || null,
        notes: sheetData.notes || null,
      };

      const crewsTotalWorkerCount = crews.reduce((sum, crew) => sum + crew.workerCount, 0);
      if (crewsTotalWorkerCount !== finalSheetData.workerCount) {
        res.status(400).json({
          message: `Crew worker counts (${crewsTotalWorkerCount}) must equal sheet worker count (${finalSheetData.workerCount})`
        });
        return;
      }

      const finalCrews = crews.map(crew => {
        if (supervisorContext.canManage) {
          const crewSupervisor = crew.supervisor && supervisorContext.options.some(opt => opt.id === crew.supervisor)
            ? crew.supervisor
            : supervisorValidation.supervisorId;
          return { ...crew, supervisor: crewSupervisor };
        }
        return { ...crew, supervisor: supervisorValidation.supervisorId };
      });

      const result = await storage.edlsSheets.create(finalSheetData, finalCrews);

      res.status(201).json(result);
    } catch (error) {
      console.error("Failed to create EDLS sheet:", error);
      res.status(500).json({ message: "Failed to create sheet" });
    }
  });

  app.put("/api/edls/sheets/:id", requireAuth, edlsComponent, requireAccess('edls.sheet.edit', req => req.params.id), async (req, res) => {
    try {
      const parsed = updateSheetWithCrewsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ message: "Invalid request body", errors: parsed.error.flatten() });
        return;
      }

      const { id } = req.params;

      const user = (req as any).user;
      const session = req.session as any;
      const { dbUser } = await getEffectiveUser(session, user);

      if (!dbUser) {
        res.status(401).json({ message: "User not found" });
        return;
      }

      const edlsSettings = await getEdlsSettings();
      if (!edlsSettings.employer) {
        res.status(400).json({ message: "No employer configured in EDLS settings. Please configure an employer in EDLS Settings before saving sheets." });
        return;
      }

      const configuredEmployer = await storage.employers.getEmployer(edlsSettings.employer);
      if (!configuredEmployer) {
        res.status(400).json({ message: "Configured employer not found. Please update EDLS Settings with a valid employer." });
        return;
      }

      const existingSheet = await storage.edlsSheets.get(id);
      if (!existingSheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }
      
      const { crews, ...parsedSheetData } = parsed.data;

      const sheetData = {
        ...parsedSheetData,
        employerId: edlsSettings.employer,
        jobGroupId: parsedSheetData.jobGroupId !== undefined ? (parsedSheetData.jobGroupId || null) : undefined,
        facilityId: parsedSheetData.facilityId !== undefined ? (parsedSheetData.facilityId || null) : undefined,
        showStatusId: parsedSheetData.showStatusId !== undefined ? (parsedSheetData.showStatusId || null) : undefined,
        notes: parsedSheetData.notes !== undefined ? (parsedSheetData.notes || null) : undefined,
      };

      if (!sheetData.departmentId) {
        sheetData.departmentId = existingSheet.departmentId;
      }

      if (sheetData.supervisor !== undefined) {
        const supervisorContext = await getSupervisorContext(dbUser.id, id);
        const supervisorValidation = validateSupervisorForSave(
          supervisorContext,
          sheetData.supervisor || null,
          dbUser.id
        );

        if (!supervisorValidation.valid) {
          res.status(403).json({ message: supervisorValidation.error });
          return;
        }

        sheetData.supervisor = supervisorValidation.supervisorId;
      }

      if (sheetData.assignee === undefined || sheetData.assignee === null || sheetData.assignee === '') {
        const finalSupervisor = sheetData.supervisor ?? existingSheet.supervisor;
        if (finalSupervisor) {
          sheetData.assignee = finalSupervisor;
        }
      }

      const finalWorkerCount = sheetData.workerCount ?? existingSheet.workerCount;

      if (crews !== undefined) {
        if (crews.length === 0) {
          res.status(400).json({ message: "At least one crew is required" });
          return;
        }

        const crewsTotalWorkerCount = crews.reduce((sum, crew) => sum + crew.workerCount, 0);
        if (crewsTotalWorkerCount !== finalWorkerCount) {
          res.status(400).json({
            message: `Crew worker counts (${crewsTotalWorkerCount}) must equal sheet worker count (${finalWorkerCount})`
          });
          return;
        }

        const supervisorContext = await getSupervisorContext(dbUser.id, id);
        const finalSheetSupervisor = sheetData.supervisor ?? existingSheet.supervisor;

        const finalCrews = crews.map(crew => {
          const { id: crewId, ...crewData } = crew as InsertEdlsCrew & { id?: string };
          if (supervisorContext.canManage) {
            const crewSupervisor = crewData.supervisor && supervisorContext.options.some(opt => opt.id === crewData.supervisor)
              ? crewData.supervisor
              : finalSheetSupervisor;
            return { id: crewId, ...crewData, supervisor: crewSupervisor };
          }
          return { id: crewId, ...crewData, supervisor: finalSheetSupervisor };
        });

        const result = await storage.edlsSheets.update(id, sheetData, finalCrews);

        res.json(result);
      } else {
        const currentCrewsTotal = await storage.edlsCrews.getCrewsTotalWorkerCount(id);
        if (currentCrewsTotal !== finalWorkerCount) {
          res.status(400).json({
            message: `Cannot update worker count to ${finalWorkerCount}. Current crews total ${currentCrewsTotal}. Please update crews to match.`
          });
          return;
        }

        const updatedSheet = await storage.edlsSheets.update(id, sheetData);
        const updatedCrews = await storage.edlsCrews.getBySheetId(id);

        res.json({ ...updatedSheet, crews: updatedCrews });
      }
    } catch (error: any) {
      if (error?.name === 'DomainValidationError') {
        const firstError = error.errors?.[0];
        res.status(400).json({ message: firstError?.message || "Validation failed" });
        return;
      }
      console.error("Failed to update EDLS sheet:", error);
      res.status(500).json({ message: "Failed to update sheet" });
    }
  });

  app.delete("/api/edls/sheets/:id", requireAuth, edlsComponent, requireAccess('admin'), async (req, res) => {
    try {
      const { id } = req.params;

      const existingSheet = await storage.edlsSheets.get(id);
      if (!existingSheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }

      await storage.edlsSheets.delete(id);
      await cleanUpNotesForDeletedRecord(EDLS_SHEET_NOTES_CONTEXT, id);
      res.status(204).send();
    } catch (error: any) {
      if (error?.name === 'DomainValidationError') {
        const firstError = error.errors?.[0];
        res.status(400).json({ message: firstError?.message || "Validation failed" });
        return;
      }
      console.error("Failed to delete EDLS sheet:", error);
      res.status(500).json({ message: "Failed to delete sheet" });
    }
  });

  app.get("/api/edls/sheets/:sheetId/crews", requireAuth, edlsComponent, requireAccess('edls.sheet.view', req => req.params.sheetId), async (req, res) => {
    try {
      const { sheetId } = req.params;

      const sheet = await storage.edlsSheets.get(sheetId);
      if (!sheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }

      const crews = await storage.edlsCrews.getBySheetIdWithRelations(sheetId);
      res.json(crews);
    } catch (error) {
      console.error("Failed to fetch crews:", error);
      res.status(500).json({ message: "Failed to fetch crews" });
    }
  });

  app.get("/api/edls/sheets/:sheetId/assignments", requireAuth, edlsComponent, requireAccess('edls.sheet.view', req => req.params.sheetId), async (req, res) => {
    try {
      const { sheetId } = req.params;

      const sheet = await storage.edlsSheets.get(sheetId);
      if (!sheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }

      const employer = await storage.employers.getEmployer(sheet.employerId);
      const industryId = employer?.industryId ?? null;

      const assignments = await storage.edlsAssignments.getBySheetId(sheetId, industryId);
      res.json(assignments);
    } catch (error) {
      console.error("Failed to fetch assignments:", error);
      res.status(500).json({ message: "Failed to fetch assignments" });
    }
  });

  app.get("/api/edls/sheets/:id/next-assignments", requireAuth, edlsComponent, requireAccess('edls.sheet.view', req => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const sheet = await storage.edlsSheets.get(id);
      if (!sheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }

      const assignments = await storage.edlsAssignments.getBySheetId(id);
      const workerIds = Array.from(new Set(assignments.map(a => a.workerId)));

      // Next assignment = earliest assignment on a non-trashed sheet strictly
      // after this sheet's date (one sheet per worker per day is DB-enforced).
      const upcoming = await storage.edlsAssignments.getNextAssignmentsForWorkerIds(
        workerIds,
        sheet.ymd,
      );

      const next: Record<string, unknown | null> = {};
      for (const workerId of workerIds) {
        next[workerId] = upcoming.get(workerId) ?? null;
      }

      res.json({ next });
    } catch (error) {
      console.error("Failed to fetch next assignments:", error);
      res.status(500).json({ message: "Failed to fetch next assignments" });
    }
  });

  const createAssignmentSchema = z.object({
    workerId: z.string().min(1, "Worker ID is required"),
  });
  const assignmentGenerationSchema = z.object({ generationId: z.string().uuid() });

  app.post("/api/edls/sheets/:sheetId/crews/:crewId/assignments", requireAuth, edlsComponent, requireAccess('edls.sheet.assign', req => req.params.sheetId), async (req, res) => {
    try {
      const { sheetId, crewId } = req.params;
      const parsed = createAssignmentSchema.safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ message: "Invalid request", errors: parsed.error.flatten() });
        return;
      }

      const crew = await storage.edlsCrews.get(crewId);
      if (!crew) {
        res.status(404).json({ message: "Crew not found" });
        return;
      }

      if (crew.sheetId !== sheetId) {
        res.status(400).json({ message: "Crew does not belong to this sheet" });
        return;
      }

      const sheet = await storage.edlsSheets.get(sheetId);
      if (!sheet) {
        res.status(404).json({ message: "Sheet not found" });
        return;
      }

      const worker = await storage.workers.getWorker(parsed.data.workerId);
      if (!worker) {
        res.status(404).json({ message: "Worker not found" });
        return;
      }

      const workerEdlsRow = await storage.workerEdls.getByWorker(parsed.data.workerId);
      if (!workerEdlsRow || !workerEdlsRow.active) {
        res.status(400).json({ message: "Worker is not active in EDLS" });
        return;
      }

      const assignment = await storage.edlsAssignments.create({
        crewId,
        workerId: parsed.data.workerId,
        ymd: sheet.ymd as string,
      }, sheetId);

      res.status(201).json(assignment);
    } catch (error: any) {
      if (error?.name === 'DomainValidationError') {
        const firstError = error.errors?.[0];
        res.status(400).json({ message: firstError?.message || "Validation failed" });
        return;
      }
      if (getDatabaseError(error)?.code === '23505') {
        res.status(400).json({ message: "Worker is already assigned on this date" });
        return;
      }
      console.error("Failed to create assignment:", error);
      res.status(500).json({ message: "Failed to create assignment" });
    }
  });

  app.delete(
    "/api/edls/sheets/:sheetId/assignments/:assignmentId",
    requireAuth,
    edlsComponent,
    requireAccess('edls.sheet.assign', (req) => req.params.sheetId),
    async (req, res) => {
      try {
        const { sheetId, assignmentId } = req.params;
        const generation = assignmentGenerationSchema.safeParse(req.body);
        if (!generation.success) {
          res.status(400).json({ message: "Assignment version is required" });
          return;
        }

        const sheet = await storage.edlsSheets.get(sheetId);
        if (!sheet) {
          res.status(404).json({ message: "Sheet not found" });
          return;
        }

        const assignment = await storage.edlsAssignments.get(assignmentId);
        if (!assignment) {
          res.status(404).json({ message: "Assignment not found" });
          return;
        }

        const crew = assignment.crewId ? await storage.edlsCrews.get(assignment.crewId) : undefined;
        if (!crew || crew.sheetId !== sheetId) {
          res.status(404).json({ message: "Assignment not found on this sheet" });
          return;
        }

        const cleared = await storage.edlsAssignments.delete(assignmentId, crew.id, generation.data.generationId);
        if (!cleared) {
          res.status(404).json({ message: "Assignment not found on this sheet" });
          return;
        }
        res.status(204).send();
      } catch (error) {
        console.error("Failed to delete assignment:", error);
        res.status(500).json({ message: "Failed to delete assignment" });
      }
    }
  );

  app.patch(
    "/api/edls/sheets/:sheetId/assignments/:assignmentId",
    requireAuth,
    edlsComponent,
    requireAccess('edls.sheet.assign', (req) => req.params.sheetId),
    async (req, res) => {
      try {
        const { sheetId, assignmentId } = req.params;

        const sheet = await storage.edlsSheets.get(sheetId);
        if (!sheet) {
          res.status(404).json({ message: "Sheet not found" });
          return;
        }

        const assignment = await storage.edlsAssignments.get(assignmentId);
        if (!assignment) {
          res.status(404).json({ message: "Assignment not found" });
          return;
        }

        const crew = assignment.crewId ? await storage.edlsCrews.get(assignment.crewId) : undefined;
        if (!crew || crew.sheetId !== sheetId) {
          res.status(404).json({ message: "Assignment not found on this sheet" });
          return;
        }

        const parsed = updateAssignmentExtraSchema.extend({
          generationId: z.string().uuid(),
        }).safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ message: "Invalid data", errors: parsed.error.errors });
          return;
        }

        const { generationId, ...data } = parsed.data;
        const updated = await storage.edlsAssignments.updateData(assignmentId, data, crew.id, generationId);
        if (!updated) {
          res.status(404).json({ message: "Assignment not found on this sheet" });
          return;
        }
        res.json(updated);
      } catch (error) {
        console.error("Failed to update assignment:", error);
        res.status(500).json({ message: "Failed to update assignment" });
      }
    }
  );

  const setStatusSchema = z.object({
    status: z.enum(edlsSheetStatusEnum),
    reason: z.string().trim().optional(),
  });

  const trashLockSchema = z.object({
    trashLock: z.boolean(),
  });

  const notificationsEnabledSchema = z.object({
    notificationsEnabled: z.boolean(),
  });

  app.patch(
    "/api/edls/sheets/:id/trash-lock",
    requireAuth,
    edlsComponent,
    requireAccess('edls.sheet.assign', (req) => req.params.id),
    async (req, res) => {
      try {
        const { id } = req.params;
        const parsed = trashLockSchema.safeParse(req.body);

        if (!parsed.success) {
          res.status(400).json({ message: "Invalid request", errors: parsed.error.flatten() });
          return;
        }

        const existingSheet = await storage.edlsSheets.get(id);
        if (!existingSheet) {
          res.status(404).json({ message: "Sheet not found" });
          return;
        }

        const currentData = (existingSheet.data as Record<string, any>) || {};
        const updatedData = { ...currentData, trashLock: parsed.data.trashLock };

        const updatedSheet = await storage.edlsSheets.update(id, { data: updatedData });
        res.json(updatedSheet);
      } catch (error) {
        console.error("Failed to update trash lock:", error);
        res.status(500).json({ message: "Failed to update trash lock" });
      }
    }
  );

  /**
   * The only write path for the sheet's worker-notification opt-in. Same
   * middleware chain and the same `edls.sheet.assign` authorization as the trash
   * lock above, which is what refuses the change on a Scheduled or Trash
   * sheet. Unlike the trash lock this is a plain column, not a key in the
   * sheet's `data` JSONB.
   *
   * Turning the flag on sends nothing by itself: the worker notifier fires on
   * a status arrival, and a sheet that already passed its trigger status is
   * not revisited.
   */
  app.patch(
    "/api/edls/sheets/:id/notifications-enabled",
    requireAuth,
    edlsComponent,
    requireAccess('edls.sheet.assign', (req) => req.params.id),
    async (req, res) => {
      try {
        const { id } = req.params;
        const parsed = notificationsEnabledSchema.safeParse(req.body);
        
        if (!parsed.success) {
          res.status(400).json({ message: "Invalid request", errors: parsed.error.flatten() });
          return;
        }
        
        const existingSheet = await storage.edlsSheets.get(id);
        if (!existingSheet) {
          res.status(404).json({ message: "Sheet not found" });
          return;
        }
        
        const updatedSheet = await storage.edlsSheets.update(id, {
          notificationsEnabled: parsed.data.notificationsEnabled,
        });
        res.json(updatedSheet);
      } catch (error) {
        console.error("Failed to update sheet notifications flag:", error);
        res.status(500).json({ message: "Failed to update notifications setting" });
      }
    }
  );

  app.get(
    "/api/edls/sheets/:id/unlock-reason",
    requireAuth,
    edlsComponent,
    requireAccess("edls.sheet.view", req => req.params.id),
    async (_req, res) => {
      try {
        res.json(await getSheetUnlockReasonConfig());
      } catch (error) {
        console.error("Failed to load sheet unlock reason configuration:", error);
        res.status(500).json({ message: "Unable to load the unlock reason configuration. Please check EDLS Settings." });
      }
    },
  );

  app.patch(
    "/api/edls/sheets/:id/status",
    requireAuth,
    edlsComponent,
    requireAccess('edls.sheet.set_status', {
      getEntityId: (req) => req.params.id,
      getEntityData: (req) => ({ targetStatus: req.body.status }),
    }),
    async (req, res) => {
      try {
        const { id } = req.params;
        const parsed = setStatusSchema.safeParse(req.body);

        if (!parsed.success) {
          res.status(400).json({ message: "Invalid status", errors: parsed.error.flatten() });
          return;
        }

        const existingSheet = await storage.edlsSheets.get(id);
        if (!existingSheet) {
          res.status(404).json({ message: "Sheet not found" });
          return;
        }
        
        let unlockNote: { typeId: string; userId: string; reason: string } | undefined;
        if (existingSheet.status === "lock" && parsed.data.status !== "lock") {
          const config = await getSheetUnlockReasonConfig();
          if (config.error) {
            res.status(400).json({ message: config.error });
            return;
          }
          if (config.required && config.noteTypeId) {
            if (!parsed.data.reason) {
              res.status(400).json({ message: "A reason is required to unlock this sheet." });
              return;
            }
            const context = getEntityNoteContext(EDLS_SHEET_NOTES_CONTEXT)!;
            if (!(await context.checkAccess("manage", id, req))) {
              res.status(403).json({ message: "Insufficient permissions to record an unlock reason." });
              return;
            }
            const { dbUser } = await getEffectiveUser(req.session as any, (req as any).user);
            if (!dbUser) {
              res.status(401).json({ message: "User not found" });
              return;
            }
            unlockNote = { typeId: config.noteTypeId, userId: dbUser.id, reason: parsed.data.reason };
          }
        }
        const updatedSheet = await storage.edlsSheets.update(id, { status: parsed.data.status });
        if (!updatedSheet) {
          res.status(404).json({ message: "Sheet not found" });
          return;
        }
        if (unlockNote) {
          // Advisory: the sheet update has completed; a failed note must not
          // turn this into an apparent failed status change or replay that write.
          try {
            await storage.entityNotes.create({
              contextId: EDLS_SHEET_NOTES_CONTEXT,
              entityId: id,
              typeId: unlockNote.typeId,
              userId: unlockNote.userId,
              subject: "Sheet unlocked",
              body: unlockNote.reason,
              data: null,
            });
            res.json({ ...updatedSheet, unlockNoteSaved: true });
          } catch (error) {
            console.error("Sheet status changed but unlock note could not be saved:", error);
            res.json({
              ...updatedSheet,
              unlockNoteSaved: false,
              unlockNoteWarning: "The sheet status changed, but the unlock reason note was not saved. Copy the reason below and add it from the Notes tab.",
            });
          }
          return;
        }
        res.json(updatedSheet);
      } catch (error) {
        console.error("Failed to update sheet status:", error);
        res.status(500).json({ message: "Failed to update sheet status" });
      }
    }
  );

  const copySheetSchema = z.object({
    targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
  });

  app.post(
    "/api/edls/sheets/:id/copy",
    requireAuth,
    edlsComponent,
    requireAccess('edls.sheet.copy', req => req.params.id),
    async (req, res) => {
      try {
        const { id } = req.params;
        const parsed = copySheetSchema.safeParse(req.body);

        if (!parsed.success) {
          res.status(400).json({ message: "Invalid request body", errors: parsed.error.flatten() });
          return;
        }

        const { targetDate } = parsed.data;

        // Get the source sheet with crews
        const sourceSheet = await storage.edlsSheets.getWithRelations(id);
        if (!sourceSheet) {
          res.status(404).json({ message: "Sheet not found" });
          return;
        }

        // Validate target date is different from source
        if (targetDate === sourceSheet.ymd) {
          res.status(400).json({ message: "Target date must be different from the source sheet date" });
          return;
        }

        // Get source crews
        const sourceCrews = await storage.edlsCrews.getBySheetId(id);

        // Get all assignments for the source sheet
        const sourceAssignments = await storage.edlsAssignments.getBySheetId(id);

        // Prepare crew data for the new sheet (without IDs)
        const newCrewsData = sourceCrews.map(crew => ({
          title: crew.title,
          workerCount: crew.workerCount,
          sequence: crew.sequence,
          supervisor: crew.supervisor,
          location: crew.location,
          startTime: crew.startTime,
          endTime: crew.endTime,
          taskId: crew.taskId,
          data: crew.data as InsertEdlsCrew["data"],
        }));

        // Create the new sheet with crews
        // Copy data but exclude trashLock (new sheet should start without protection)
        const sourceData = (sourceSheet.data as Record<string, any>) || {};
        const { trashLock: _, ...copiedData } = sourceData;
        
        // `notificationsEnabled` is deliberately not carried over either: a
        // copy starts with worker notifications OFF whatever the source sheet
        // had, so it is simply left off the insert and takes the column
        // default.
        
        const newSheetData = {
          ymd: targetDate,
          title: sourceSheet.title,
          workerCount: sourceSheet.workerCount,
          departmentId: sourceSheet.departmentId,
          employerId: sourceSheet.employerId,
          supervisor: sourceSheet.supervisor,
          assignee: sourceSheet.assignee,
          jobGroupId: sourceSheet.jobGroupId,
          facilityId: sourceSheet.facilityId,
          showStatusId: sourceSheet.showStatusId,
          notes: sourceSheet.notes,
          status: 'draft' as const,
          data: Object.keys(copiedData).length > 0 ? copiedData : undefined,
        };

        const newSheet = await storage.edlsSheets.create(newSheetData, newCrewsData);

        // Get the newly created crews to map old crew IDs to new ones
        const newCrews = await storage.edlsCrews.getBySheetId(newSheet.id);

        // Build a mapping from old crew sequence to new crew ID
        const crewIdMap = new Map<string, string>();
        for (const sourceCrew of sourceCrews) {
          const matchingNewCrew = newCrews.find(nc => nc.sequence === sourceCrew.sequence);
          if (matchingNewCrew) {
            crewIdMap.set(sourceCrew.id, matchingNewCrew.id);
          }
        }

        // Copy assignments, tracking failures
        const failedAssignments: Array<{ workerId: string; workerName: string; reason: string }> = [];
        let successCount = 0;

        for (const assignment of sourceAssignments) {
          const newCrewId = assignment.crewId ? crewIdMap.get(assignment.crewId) : undefined;
          if (!newCrewId) {
            failedAssignments.push({
              workerId: assignment.workerId,
              workerName: assignment.worker ?
                (assignment.worker.family && assignment.worker.given
                  ? `${assignment.worker.family}, ${assignment.worker.given}`
                  : assignment.worker.displayName || `Worker ${assignment.worker.siriusId || assignment.workerId.slice(0, 8)}`)
                : assignment.workerId,
              reason: "Could not find matching crew in new sheet",
            });
            continue;
          }

          try {
            await storage.edlsAssignments.create({
              ymd: targetDate,
              crewId: newCrewId,
              workerId: assignment.workerId,
              data: assignment.data as Record<string, unknown> | undefined,
            });
            successCount++;
          } catch (error: any) {
            const workerName = assignment.worker ?
              (assignment.worker.family && assignment.worker.given
                ? `${assignment.worker.family}, ${assignment.worker.given}`
                : assignment.worker.displayName || `Worker ${assignment.worker.siriusId || assignment.workerId.slice(0, 8)}`)
              : assignment.workerId;

            failedAssignments.push({
              workerId: assignment.workerId,
              workerName,
              reason: error.message || "Unknown error",
            });
          }
        }

        res.status(201).json({
          newSheetId: newSheet.id,
          successCount,
          failedAssignments,
        });
      } catch (error) {
        console.error("Failed to copy sheet:", error);
        res.status(500).json({ message: "Failed to copy sheet" });
      }
    }
  );
}
