import { getDatabaseError } from "@shared/utils/database-error";
import { contactEmailInput } from "@shared/utils/contact-email";
import { componentStartups } from "./generated/component-startups";
import { respondContactEmailError } from "./services/contact-email-access";
import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { stringify } from "csv-stringify/sync";
import { createBoundedUpload } from "./middleware/bounded-upload";
import { sql } from "drizzle-orm";
import { ALTERNATE_TAX_ID } from "@shared/utils/worker-tax-identity";
import { storage } from "./storage";
import { pickFirstByAccountOrder, toChargeConfig } from "./plugins/ledger/charge/charge-config-resolution";
import { insertWorkerSchema, type WorkerId, type ContactPostal, type PhoneNumber } from "@shared/schema";
import { z } from "zod";
import { normalizeWorkerDirectoryFilters, WorkerDirectoryFilterError } from "@shared/worker-directory-filters";
import { registerUserRoutes } from "./modules/users";
import { resolveLinkedWorkerId } from "./auth/worker-link";
import { registerVariableRoutes } from "./modules/system/variables";
import { buildTimeZoneContext } from "./modules/system/timezone";
import { registerAuthSettingsRoutes } from "./modules/auth-settings";
import { getSessionIdleTimeoutSettings } from "./auth/session-idle-timeout";
import { registerEnvRoutes } from "./modules/system/env";
import { registerDenormRoutes } from "./modules/system/denorm";
import { registerContactPostalRoutes } from "./modules/contact-postal";
import { registerPhoneNumberRoutes } from "./modules/phone-numbers";
import { registerCommRoutes } from "./modules/comm";
import { registerCommPostalPreviewRoutes } from "./modules/comm-postal-preview";
import { registerEntityFileContexts } from "./modules/entity-files-contexts";
import { registerCatalogRoutes } from "./modules/catalogs";
import { registerEntityFileAreasCatalog } from "./services/entity-files/catalog";
import { registerEntityNoteAreasCatalog } from "./services/entity-notes/catalog";
import { registerRecordHistoryAreasCatalog } from "./storage/entity-metadata-record-catalog";
import { registerOptionsListsCatalog } from "./storage/unified-options-catalog";
import { registerPluginKindsCatalog } from "./plugins/_core/kinds-catalog";
import { registerEntityFileRoutes } from "./modules/entity-files";
import { registerEntityMetadataRoutes } from "./modules/entity-metadata";
import { registerRecordGoRoutes } from "./modules/record-go";
import { wireEntityFilesFileReadAccess } from "./services/entity-files/file-read-access";
import { initEntityFilesDeleteCleanup } from "./services/entity-files/delete-cleanup";
import { assertEntityMetadataRecordTablesComplete } from "./storage/entity-metadata-record-tables";
import { registerEmployerContactRoutes } from "./modules/employers/contacts";
import { registerConsolidatedOptionsRoutes } from "./modules/options-routes";
import { getOptionsType } from "./modules/options-registry";
import { registerWorkerIdsRoutes } from "./modules/workers/ids";
import { registerWorkerExportRoute } from "./modules/workers/export";
import { registerAddressValidationRoutes } from "./modules/address-validation";
import {
  registerMasqueradeRoutes,
  getEffectiveUser,
} from "./modules/masquerade";
import { registerDashboardRoutes } from "./modules/dashboard";
import {
  registerComponentRoutes,
  getEnabledComponentIds,
} from "./modules/components";
import { registerWorkerUsersRoutes } from "./modules/workers/users";
import { registerWizardRoutes } from "./modules/wizards";
import { registerWizardDispatcherRoutes } from "./plugins/wizards";
import { registerFileRoutes } from "./modules/files";
import { registerLedgerPaymentMethodRoutes } from "./modules/ledger/payment-methods";
import { registerLedgerWcVendorRoutes } from "./modules/ledger/wc-vendors";
import { registerWcVendorRoutes } from "./modules/system/wc-vendors";
import { registerLedgerAccountRoutes } from "./modules/ledger/accounts";
import { registerLedgerEaRoutes } from "./modules/ledger/ea";
import { registerLedgerPaymentRoutes } from "./modules/ledger/payments";
import { registerLedgerPaymentBatchRoutes } from "./modules/ledger/payment-batches";
import { registerLedgerPaymentAttemptRoutes } from "./modules/ledger/payment-attempts";
import { registerAccessPolicyRoutes } from "./modules/access-policies";
import { registerLogRoutes } from "./modules/system/logs";
import { registerProcessRoutes } from "./modules/system/processes";
import { registerWorkerWshRoutes } from "./modules/worker-wsh";
import { registerWorkerMshRoutes } from "./modules/worker-msh";
import { registerWorkerHoursRoutes } from "./modules/worker-hours";
import { registerCronJobRoutes } from "./modules/system/cron";
import { registerEbsInspectionRoutes } from "./modules/system/ebs";
import { registerSystemInfoRoutes } from "./modules/system/system-info";
import { registerWcCacheAdminRoutes } from "./modules/system/wc-cache";
import { registerBootstrapRoutes } from "./modules/system/bootstrap";
import { registerBargainingUnitsRoutes } from "./modules/bargaining-units";
import { registerBusinessCalendarRoutes } from "./modules/business-calendars";
import { registerHelpRoutes } from "./modules/helps";
import { registerBulkMessageRoutes } from "./modules/bulk/messages";
import { registerEmployerComplianceRoutes } from "./modules/employer-compliance";
import { registerWorkerCommsComplianceRoutes } from "./modules/worker-comms-compliance";
import { registerEmployerRoutes, registerEmployerLookupRoutes, registerEmployerCountsRoute } from "./modules/employers/employers";
import { registerEmployerPolicyHistoryRoutes } from "./modules/employers/policy-history";
import { registerEventNotifierMetaRoutes } from "./modules/event-notifier-meta";
import { registerTokenStudioRoutes } from "./modules/token-studio";
import { registerLetterTemplateRoutes } from "./modules/letter-templates";
import { registerCommComposeRoutes } from "./modules/comm-compose";
import { registerCardcheckDefinitionsRoutes } from "./modules/cardcheck-definitions";
import { registerCardchecksRoutes } from "./modules/cardchecks";
import { registerBtuOrganizingRoutes } from "./modules/sitespecific/btu/organizing";
import { registerEsigsRoutes } from "./modules/esigs";
import { registerSessionRoutes } from "./modules/system/sessions";
import { registerFloodEventRoutes } from "./modules/system/flood";
import { registerEventsRoutes } from "./modules/events";
import { registerDispatchJobsRoutes } from "./modules/dispatch/jobs";
import { registerDispatchJobEmployerContactsRoutes } from "./modules/dispatch/job-employer-contacts";
import { registerDispatchJobGroupsRoutes } from "./modules/dispatch/job-groups";
import { registerFacilityRoutes } from "./modules/facility/facilities";
import { registerContractRoutes } from "./modules/contract/contract";
import { registerDispatchesRoutes } from "./modules/dispatch/dispatches";
import { registerWorkerDispatchStatusRoutes } from "./modules/dispatch/worker-status";
import { registerWorkerBansRoutes } from "./modules/worker-bans";
import { registerEntityNoteContexts } from "./modules/entity-notes-contexts";
import { registerEntityNotesRoutes } from "./modules/entity-notes";
import { initEntityNotesDeleteCleanup } from "./services/entity-notes/delete-cleanup";
import { requireComponent } from "./modules/components";
import { registerBtuCsgRoutes } from "./modules/sitespecific/btu/csg";
import { registerBtuTerritoriesRoutes } from "./modules/sitespecific/btu/territories";
import { registerBtuSchoolRoutes } from "./modules/sitespecific/btu/school";
import { registerBtuPoliticalRoutes } from "./modules/sitespecific/btu/political";
import { registerSnapshotsRoutes } from "./modules/snapshots";
import { registerWebServiceAdminRoutes } from "./modules/webservices/admin";
import { registerTerminologyCatalog } from "./modules/terminology-catalog";
import { registerSystemServiceRolesCatalog } from "./modules/system-service-roles-catalog";
import { registerTokenContextsCatalog } from "./modules/token-contexts-catalog";
import { registerNotifierTokenContexts } from "./plugins/event-notifier/token-contexts";
import { registerCompaniesRoutes } from "./modules/employers/companies";
import { registerPoliciesRoutes } from "./modules/policies";
import { requireAccess } from "./services/access-policy-evaluator";
import { authorizeRecordGoRequest } from "./services/record-go-access";
import { addressValidationService } from "./services/comm/validators/address";
import { isAuthenticated } from "./auth";
import { sendIfMaintenanceRefusal } from "./services/maintenance-flag";
import { normalizeWorkerFilterExtensions } from "./storage/workers/query-extensions";
import {
  isComponentEnabledSync,
} from "./services/component/cache";
import { requirePermission, requirePermissionOrAdmin } from "./middleware/require-permission";
import { registerWorkerDeleteRoute } from "./modules/workers/delete";

// Authentication middleware
const requireAuth = isAuthenticated;

export async function registerRoutes(app: Express, existingServer?: Server): Promise<Server> {
  for (const contribution of componentStartups) {
    contribution.registerEarlyRoutes?.(app, requireAuth, requirePermission, requireAccess);
  }
  // Unauthorized route for failed logins
  app.get("/unauthorized", (req, res) => {
    res.status(401).send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Unauthorized</title>
          <style>
            body {
              font-family: system-ui, -apple-system, sans-serif;
              display: flex;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              margin: 0;
              background: #f5f5f5;
            }
            .container {
              text-align: center;
              padding: 2rem;
              background: white;
              border-radius: 8px;
              box-shadow: 0 2px 8px rgba(0,0,0,0.1);
              max-width: 500px;
            }
            h1 { color: #d32f2f; margin-bottom: 1rem; }
            p { color: #666; line-height: 1.6; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>Access Denied</h1>
            <p>You do not have permission to access this application.</p>
            <p>Please contact an administrator to set up your account.</p>
          </div>
        </body>
      </html>
    `);
  });

  // GET /api/auth/user - Get current user from database
  app.get("/api/auth/user", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    next();
  }, requireAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const session = req.session as any;

      // Get effective user (handles masquerading)
      const { dbUser, originalUser } = await getEffectiveUser(session, user);
      
      if (!dbUser) {
        return res.status(404).json({ message: "User not found" });
      }

      const userPermissions = await storage.users.getUserPermissions(dbUser.id);
      const enabledComponents = await getEnabledComponentIds();
      
      // Get user's associated worker. Prefers auth_identities.metadata.workerId;
      // contact-email fallback applies only to legacy non-migrated accounts
      // (S1-migrated accounts must never email-link a worker — see
      // server/auth/worker-link.ts).
      const workerId: string | null = await resolveLinkedWorkerId(dbUser);
      
      res.json({
        user: {
          id: dbUser.id,
          email: dbUser.email,
          firstName: dbUser.firstName,
          lastName: dbUser.lastName,
          profileImageUrl: dbUser.profileImageUrl,
          isActive: dbUser.isActive,
          workerId: workerId,
          timezone: dbUser.timezone ?? null,
        },
        // Both halves of the display-zone decision, published together: the
        // client resolves which zone to render dates in from these plus its
        // own runtime zone (resolveEffectiveTimeZone in shared/utils/timezone).
        // Sent here rather than fetched separately so no screen can paint a
        // date before it knows which zone to paint it in.
        timezone: await buildTimeZoneContext(dbUser.timezone),
        permissions: userPermissions.map((p) => p.key),
        components: enabledComponents,
        masquerade: session.masqueradeUserId
          ? {
              isMasquerading: true,
              originalUser: originalUser
                ? {
                    id: originalUser.id,
                    email: originalUser.email,
                    firstName: originalUser.firstName,
                    lastName: originalUser.lastName,
                  }
                : null,
            }
          : {
              isMasquerading: false,
            },
      });
    } catch (error) {
      console.error("Failed to fetch user info:", error);
      res.status(500).json({ message: "Failed to fetch user info" });
    }
  });

  app.get("/api/auth/session-idle", requireAuth, async (req, res) => {
    const settings = await getSessionIdleTimeoutSettings(storage);
    const session = req.session as any;
    session.sessionIdleReadOnlyCheck = true;
    const lastActivityMs = Date.parse(session.sessionIdleLastActivityAt ?? "");
    res.json({
      enabled: settings.enabled,
      deadline: settings.enabled && Number.isFinite(lastActivityMs)
        ? new Date(lastActivityMs + settings.timeoutMinutes * 60_000).toISOString()
        : null,
    });
  });

  app.post("/api/auth/session-idle/continue", requireAuth, async (req, res) => {
    const settings = await getSessionIdleTimeoutSettings(storage);
    const now = new Date();
    (req.session as any).sessionIdleLastActivityAt = now.toISOString();
    res.json({
      enabled: settings.enabled,
      deadline: settings.enabled
        ? new Date(now.getTime() + settings.timeoutMinutes * 60_000).toISOString()
        : null,
    });
  });

  // Register access policy evaluation routes
  registerAccessPolicyRoutes(app);

  // Register masquerade routes
  registerMasqueradeRoutes(app, requireAuth, requirePermission);

  // Register session management routes
  registerSessionRoutes(app, requireAuth, storage);

  // Register flood events routes
  registerFloodEventRoutes(app, requireAuth, storage);

  // Register user management routes
  registerUserRoutes(app, requireAuth, requirePermission);
  registerLetterTemplateRoutes(app, requireAccess);

  // Register worker users routes (create/manage user accounts for workers)
  registerWorkerUsersRoutes(app, requireAuth, requirePermission);
  
  // Register contact postal address management routes
  registerContactPostalRoutes(app, requireAuth, requirePermission, requireAccess);
  
  // Register phone number management routes
  registerPhoneNumberRoutes(app, requireAuth, requirePermission, requireAccess);

  // Register communication routes
  registerCommRoutes(app, requireAuth, requirePermission, requireAccess);
  registerCommPostalPreviewRoutes(app, requireAuth, requireAccess);


  // Entity file attachments framework: register core contexts (components
  // register theirs at startup), subscribe the immediate cleanup that removes
  // a deleted record's attachments, then the generic routes.
  registerEntityFileContexts();
  registerEntityFileAreasCatalog();
  registerPluginKindsCatalog();
  initEntityFilesDeleteCleanup();
  wireEntityFilesFileReadAccess();
  registerEntityFileRoutes(app, requireAuth);
  registerEntityMetadataRoutes(app, requireAuth, requirePermission);

  // Deliberately not behind `requireAuth`: a catalog that declares itself
  // readable before sign-in has to actually be readable before sign-in, and
  // every other one refuses an anonymous reader on its own.
  registerSystemServiceRolesCatalog();
  registerCatalogRoutes(app);
  registerRecordGoRoutes(app, requireAuth, authorizeRecordGoRequest);


  // Register employer contact routes
  registerEmployerContactRoutes(app, requireAuth, requirePermission);

  // Register trust provider contacts routes
  
  // Register consolidated options routes (/api/options/:type). What lists exist
  // and what they are called is the `options-lists` catalog, not a route here.
  registerOptionsListsCatalog();
  registerConsolidatedOptionsRoutes(app);
  
  // Register worker IDs routes
  registerWorkerIdsRoutes(app, requireAuth, requirePermission);

  // Register address validation routes
  registerAddressValidationRoutes(app, requireAuth, requirePermission);

  // Register dashboard routes
  registerDashboardRoutes(app, requireAuth, requirePermission);

  // Client-injection kind ships a grouped `{ head, bodyEnd }` shape, so
  // it overrides the generic flat-array manifest. Register first so this
  // handler wins the path match.
  const { registerClientInjectionManifestRoute } = await import(
    "./plugins/client-injection"
  );
  registerClientInjectionManifestRoute(app, requireAuth);

  // Unified plugin manifest endpoint (Task #208) — replaces the four
  // legacy per-kind manifest URLs.
  const { registerPluginsManifestRoutes } = await import("./modules/system/plugins-manifest");
  registerPluginsManifestRoutes(app, requireAuth);

  // Generic plugin admin endpoints (Task #209) — replaces the per-kind
  // enable / settings / validate-config endpoints across dashboard,
  // charge, trust-eligibility, and dispatch-eligibility.
  const { registerPluginsAdminRoutes } = await import("./modules/system/plugins-admin");
  registerPluginsAdminRoutes(app, requireAuth);

  // System status routes (Task #951) — admin-gated list + rescan endpoints
  // over the in-memory status collector.
  const { registerSystemStatusRoutes } = await import("./modules/system/status");
  registerSystemStatusRoutes(app, requireAuth);

  // Quicksearch — the search-from-anywhere endpoint. Which searchers run is
  // decided server-side from the caller's roles, never from the request.
  const { registerQuicksearchRoutes } = await import("./modules/system/quicksearch");
  registerQuicksearchRoutes(app, requireAuth);

  // Register wizard routes
  registerWizardRoutes(app, requireAuth, requirePermission);
  // Fixed dispatcher route set for framework (plugin-based) wizards.
  // Adding a wizard plugin adds ZERO routes.
  registerWizardDispatcherRoutes(app, requireAuth);

  // Pluggable main navigation: GET /api/menu resolves the selected menu
  // plugin's tree per user (permission / policy / component gates).
  const { registerMenuRoutes } = await import("./plugins/menu");
  registerMenuRoutes(app, requireAuth);

  // Register file management routes
  registerFileRoutes(app, requireAuth, requirePermission);

  // Admin raw file browser (Task #924)
  const { registerFileBrowserRoutes } = await import("./modules/file-browser");
  registerFileBrowserRoutes(app, requireAuth);

  // Register component configuration routes
  registerComponentRoutes(app, requireAuth, requirePermission);

  // Register provider-generic ledger payment-method routes
  registerLedgerPaymentMethodRoutes(app, requireAuth);

  // Register the ledger-owned wc-vendors routes (accepted payment types). The
  // component-neutral vendor list + connection test are registered separately,
  // off /api/ledger/, so they survive the ledger component being off.
  registerLedgerWcVendorRoutes(app);
  registerWcVendorRoutes(app);

  // Register ledger/accounts routes
  registerLedgerAccountRoutes(app);

  // Register ledger/EA routes
  registerLedgerEaRoutes(app);

  // Register ledger/payments routes
  registerLedgerPaymentRoutes(app);

  // Register ledger/payment-batches routes
  registerLedgerPaymentBatchRoutes(app);
  registerLedgerPaymentAttemptRoutes(app, requireAuth);

  // Register log management routes
  registerLogRoutes(app, requireAuth, requirePermission, requireAccess);
  registerProcessRoutes(app, requireAccess);
  registerWorkerWshRoutes(app, requireAuth, requirePermission, requireAccess, storage.workerWsh);
  registerWorkerMshRoutes(app, requireAuth, requirePermission, requireAccess, storage.workerMsh);
  registerWorkerHoursRoutes(app, requireAuth, requirePermission, requireAccess, storage.workerHours, storage.ledger);
  

  // Register cron job management routes
  registerCronJobRoutes(app, requireAuth, requirePermission);
  const { registerOneoffRoutes } = await import("./modules/system/oneoff");
  registerOneoffRoutes(app, requireAuth);

  // Register read-only EBS (deferred event bus) inspection routes (admin)
  registerEbsInspectionRoutes(app);

  // Read-only admin system info (database source) routes
  registerSystemInfoRoutes(app);
  // Register web client cache viewer routes (admin): what we asked third
  // parties, what they answered, and a per-entry force-expire.
  registerWcCacheAdminRoutes(app);

  // Charge plugin configs are served by the unified generic config routes
  // (registerPluginsConfigRoutes); the bespoke charge route was removed in
  // Task #355.

  // Register eligibility plugin routes

  // Generic plugin config CRUD + search endpoints. Registered AFTER every
  // per-kind config route so any existing kind-specific handlers take
  // precedence. These generic routes operate solely on the unified
  // plugin_configs tables and remain dormant for any kind that still owns
  // specific routes.
  const { registerPluginsConfigRoutes } = await import("./modules/system/plugins-config");
  registerPluginsConfigRoutes(app, requireAuth);

  // Register terminology routes
  // Terminology has no routes of its own: the configured wording is read and
  // written through the generic variable routes, and what terms exist is the
  // `terminology` catalog.
  registerTerminologyCatalog();

  // What each Template Studio surface's templates are about. The
  // notifier family is generated from the notifier registry (one context
  // per token-templated notifier); the fixed surfaces — bulk messaging
  // and the compose screens — register their own from their route
  // modules, beside the roots they name.
  registerNotifierTokenContexts();
  registerTokenContextsCatalog();

  // Register bootstrap routes (no auth required - intentionally public for initial setup)
  registerBootstrapRoutes(app);

  // Register policies configuration routes
  registerPoliciesRoutes(app, requireAuth, requireAccess, storage);

  // Register bargaining units configuration routes
  registerBargainingUnitsRoutes(app, requireAuth, requireAccess, storage);

  registerBusinessCalendarRoutes(app, requireAuth, requireAccess, storage);
  registerHelpRoutes(app, requireAuth, requireAccess, storage);


  // Register bulk message routes
  registerBulkMessageRoutes(app, requireAuth, requireAccess, storage);

  // Register employer compliance dashboard routes
  registerEmployerComplianceRoutes(app, requireAuth);
  registerWorkerCommsComplianceRoutes(app, requireAuth);

  // Register worker steward assignments routes

  // Register employer policy history routes
  registerEmployerPolicyHistoryRoutes(app, requireAuth, requireAccess, storage);

  
  // Register event-notifier admin metadata routes (staff user picker source)
  registerEventNotifierMetaRoutes(app, requireAuth, requireAccess, storage);

  // Register generic Template Studio token endpoints (catalog, record
  // pickers, preview) shared by every token-editing surface
  registerTokenStudioRoutes(app, requireAuth, requireAccess, storage);

  // Register manual-compose token endpoints: the Template Studio on the
  // Communications tabs, bound to the record the page is about
  registerCommComposeRoutes(app, requireAuth, requireAccess);
  
  // Register cardcheck definitions routes
  registerCardcheckDefinitionsRoutes(
    app,
    requireAuth,
    requirePermission,
    requireAccess,
  );

  // Register cardchecks routes
  registerCardchecksRoutes(app, requireAuth, requirePermission, requireAccess);
  // Literal /api/employers/organizing must precede /api/employers/:id.
  registerBtuOrganizingRoutes(app, requireAuth, requirePermission, requireAccess);

  // Register e-signature routes
  registerEsigsRoutes(app, requireAuth, requirePermission, requireAccess, storage);

  // Worker routes (protected with authentication and permissions)

  // GET /api/workers/with-details - Get all workers with contact and phone data (optimized for list view)
  app.get("/api/workers/with-details", requireAuth, requireAccess("worker.list"), async (req, res) => {
    try {
      const workers = await storage.workers.getWorkersWithDetails();
      res.json(workers);
    } catch (error) {
      console.error("Failed to fetch workers with details:", error);
      res.status(500).json({ message: "Failed to fetch workers" });
    }
  });

  // Shared parser for the workers-with-details listing filters. Both the paginated
  // listing and the "all matching IDs" endpoint route through this single helper
  // so the two query interpretations cannot drift.
  const parseWorkersWithDetailsFilters = (query: Record<string, unknown>) => {
    const directoryFilters = normalizeWorkerDirectoryFilters(query);
    const nameIdSearch = typeof query.nameIdSearch === 'string' ? query.nameIdSearch : undefined;
    const contactSearch = typeof query.contactSearch === 'string' ? query.contactSearch : undefined;
    const sortOrderParam = query.sortOrder as string;
    const sortOrder: 'asc' | 'desc' = sortOrderParam === 'desc' ? 'desc' : 'asc';
    const sortByParam = query.sortBy as string;
    const validSortByValues = ['lastName', 'firstName', 'employer'] as const;
    const sortBy = (validSortByValues as readonly string[]).includes(sortByParam)
      ? (sortByParam as 'lastName' | 'firstName' | 'employer')
      : 'lastName';

    const employerId = typeof query.employerId === 'string' && query.employerId !== 'all' ? query.employerId : undefined;
    const employerTypeId = typeof query.employerTypeId === 'string' && query.employerTypeId !== 'all' ? query.employerTypeId : undefined;
    const bargainingUnitId = typeof query.bargainingUnitId === 'string' && query.bargainingUnitId !== 'all' ? query.bargainingUnitId : undefined;
    const contactStatusParam = query.contactStatus as string;
    const validContactStatuses = ['all', 'has_email', 'missing_email', 'has_phone', 'missing_phone', 'has_address', 'missing_address', 'complete', 'incomplete'];
    const contactStatus = validContactStatuses.includes(contactStatusParam) ? (contactStatusParam as any) : 'all';
     const hasMultipleEmployers = query.hasMultipleEmployers === 'true' || query.hasMultipleEmployers === true;
    const jobTitle = typeof query.jobTitle === 'string' && query.jobTitle.trim() ? query.jobTitle.trim() : undefined;
    const memberStatusId = typeof query.memberStatusId === 'string' && query.memberStatusId !== 'all' ? query.memberStatusId : undefined;
    const representativeId = typeof query.representativeId === 'string' && query.representativeId !== 'all' ? query.representativeId : undefined;
    const roleFilters = normalizeWorkerFilterExtensions(query);

    return {
      nameIdSearch,
      contactSearch,
      sortOrder,
      sortBy,
      employerId,
      employerTypeId,
      bargainingUnitId,
      contactStatus,
      hasMultipleEmployers,
      jobTitle,
      memberStatusId,
      representativeId,
      ...directoryFilters,
      ...roleFilters,
    };
  };

  // GET /api/workers/with-details/paginated - Get paginated workers with contact data
  app.get("/api/workers/with-details/paginated", requireAccess("worker.list"), async (req, res) => {
    try {
      if ('ssn' in req.query || 'ssnFilter' in req.query) return res.status(400).json({ message: "SSN filters require a secure request body" });
      const rawPage = parseInt(req.query.page as string);
      const rawPageSize = parseInt(req.query.pageSize as string);
      const page = isNaN(rawPage) || rawPage < 1 ? 1 : rawPage;
      const pageSize = isNaN(rawPageSize) || rawPageSize < 1 ? 50 : Math.min(rawPageSize, 100);
      const filters = parseWorkersWithDetailsFilters(req.query);

      const result = await storage.workers.getWorkersWithDetailsPaginated({
        page,
        pageSize,
        ...filters,
      });
      res.json(result);
    } catch (error) {
      if (error instanceof WorkerDirectoryFilterError) {
        return res.status(400).json({ message: error.message });
      }
      console.error("Failed to fetch paginated workers:", error);
      res.status(500).json({ message: "Failed to fetch workers" });
    }
  });

  // GET /api/workers/with-details/all-ids - Return all matching contact IDs for the same filters as the paginated list
  app.get("/api/workers/with-details/all-ids", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      if ('ssn' in req.query || 'ssnFilter' in req.query) return res.status(400).json({ message: "SSN filters require a secure request body" });
      const filters = parseWorkersWithDetailsFilters(req.query);
      const contactIds = await storage.workers.getAllMatchingContactIds(filters);
      res.json({ contactIds, total: contactIds.length });
    } catch (error) {
      if (error instanceof WorkerDirectoryFilterError) {
        return res.status(400).json({ message: error.message });
      }
      console.error("Failed to fetch matching worker contact IDs:", error);
      res.status(500).json({ message: "Failed to fetch matching workers" });
    }
  });

  // Sensitive searches are exclusively POSTed and authorized against the
  // effective (possibly masqueraded) user before any database read.
  const { registerWorkerSsnListRoutes } = await import("./modules/workers/ssn-list-routes");
  registerWorkerSsnListRoutes(
    app, requireAccess("worker.list"), requireAuth, requirePermission,
    storage.workers, parseWorkersWithDetailsFilters,
  );

  // POST /api/workers/latest-dues - Get latest dues payment info for a batch of workers
  app.post("/api/workers/latest-dues", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { workerIds } = req.body;
      if (!Array.isArray(workerIds) || workerIds.length === 0) {
        return res.json({});
      }
      const limitedWorkerIds = workerIds.slice(0, 100);
      // Account resolution: the worker-list membership-column config (when it
      // names an account) wins; otherwise fall back to the legacy behavior of
      // the first enabled btu-dues-allocation charge config's account.
      const { getMembershipColumnSettings } = await import("./plugins/worker-list/settings");
      const wlSettings = await getMembershipColumnSettings();
      let duesAccountId = wlSettings?.accountId;
      if (!duesAccountId) {
        const config = pickFirstByAccountOrder(
          (await storage.pluginConfigs.search("charge", {
            pluginId: 'btu-dues-allocation',
            enabled: true,
          })).map(toChargeConfig),
        );
        const settings = (config?.settings ?? null) as { accountIds?: string[] } | null;
        duesAccountId = settings?.accountIds?.[0];
      }
      const duesMap: Record<string, { amount?: string; date?: string; balance?: string }> = {};
      if (duesAccountId) {
        const [latest, balances] = await Promise.all([
          storage.ledger.entries.getLatestByAccountAndEntities(duesAccountId, 'worker', limitedWorkerIds),
          storage.ledger.entries.getBalancesByEntityAndAccount('worker', limitedWorkerIds, [duesAccountId]),
        ]);
        for (const row of latest) {
          duesMap[row.entityId] = { amount: row.amount, date: row.date };
        }
        for (const row of balances) {
          duesMap[row.entityId] = { ...(duesMap[row.entityId] ?? {}), balance: row.total };
        }
      }
      res.json(duesMap);
    } catch (error) {
      console.error("Failed to fetch latest dues:", error);
      res.status(500).json({ message: "Failed to fetch latest dues" });
    }
  });

  // GET /api/workers/list-settings - Effective worker-list column settings for
  // staff viewers (the admin-gated /api/plugins/worker-list/configs surface is
  // not readable by plain staff, so the list page reads this instead).
  app.get("/api/workers/list-settings", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { getMembershipColumnSettings } = await import("./plugins/worker-list/settings");
      const settings = await getMembershipColumnSettings();
      res.json({
        displayMode: settings?.displayMode ?? "member-status",
        accountConfigured: !!settings?.accountId,
        cardcheckDefinitionIds: settings?.cardcheckDefinitionIds ?? [],
      });
    } catch (error) {
      console.error("Failed to fetch worker list settings:", error);
      res.status(500).json({ message: "Failed to fetch worker list settings" });
    }
  });

  // POST /api/workers/cardcheck-authorizations - Batch "has a signed cardcheck
  // of a configured definition" lookup for the displayed workers (authorization
  // display mode of the Membership column).
  app.post("/api/workers/cardcheck-authorizations", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { workerIds } = req.body;
      if (!Array.isArray(workerIds) || workerIds.length === 0) {
        return res.json({});
      }
      const limitedWorkerIds = workerIds.slice(0, 100);
      const { getMembershipColumnSettings } = await import("./plugins/worker-list/settings");
      const settings = await getMembershipColumnSettings();
      const signedIds = await storage.cardchecks.getSignedWorkerIds(
        limitedWorkerIds,
        settings?.cardcheckDefinitionIds ?? [],
      );
      const signedSet = new Set(signedIds);
      const out: Record<string, boolean> = {};
      for (const id of limitedWorkerIds) {
        out[id] = signedSet.has(id);
      }
      res.json(out);
    } catch (error) {
      console.error("Failed to fetch cardcheck authorizations:", error);
      res.status(500).json({ message: "Failed to fetch cardcheck authorizations" });
    }
  });

  registerWorkerExportRoute(app, requireAuth, requirePermission, {
    workers: storage.workers,
    workerIds: storage.workerIds,
    employers: storage.employers,
    getMemberStatusOptions: async () => {
      const config = getOptionsType("worker-ms");
      return config ? config.getAll() : [];
    },
  });

  const contactExportUpload = createBoundedUpload(5 * 1024 * 1024);

  app.post("/api/workers/contact-export", requireAuth, requirePermission("staff"), contactExportUpload.single("file"), async (req, res) => {
    try {
      const file = (req as any).file;
      const typeId = typeof req.body.typeId === "string" ? req.body.typeId : null;
      if (typeId === ALTERNATE_TAX_ID) return res.status(400).json({ message: "Alternate Tax IDs are not available for contact exports. Use another worker ID type." });

      if (!file) {
        return res.status(400).json({ message: "No file uploaded" });
      }
      if (!typeId) {
        return res.status(400).json({ message: "Worker ID type is required" });
      }

      const fileContent = file.buffer.toString("utf-8");
      const rawIds = fileContent
        .split(/[\r\n]+/)
        .map((line: string) => line.trim())
        .filter((line: string) => line.length > 0);

      if (rawIds.length === 0) {
        return res.status(400).json({ message: "File contains no IDs" });
      }
      if (rawIds.length > 10000) {
        return res.status(400).json({ message: "File contains more than 10,000 IDs. Please split into smaller batches." });
      }

      const workerIdRecords = await storage.workerIds.getByTypeAndValues(typeId, rawIds);

      const idToWorkerMap = new Map<string, string>();
      for (const rec of workerIdRecords) {
        idToWorkerMap.set(rec.value, rec.workerId);
      }

      const matchedIds: string[] = [];
      const unmatchedIds: string[] = [];
      const workerIdSet = new Set<string>();

      for (const rawId of rawIds) {
        const workerId = idToWorkerMap.get(rawId);
        if (workerId) {
          matchedIds.push(rawId);
          workerIdSet.add(workerId);
        } else {
          unmatchedIds.push(rawId);
        }
      }

      const workerIds = [...workerIdSet];

      if (workerIds.length === 0) {
        return res.json({
          matched: 0,
          unmatched: unmatchedIds.length,
          unmatchedIds,
          csvData: null,
        });
      }

      const workerData = await storage.workers.getContactExportDataByIds(workerIds);

      const workerMap = new Map<string, (typeof workerData)[0]>();
      for (const w of workerData) {
        workerMap.set(w.id, w);
      }

      const allEmployerIds = new Set<string>();
      const allMsIds = new Set<string>();
      for (const w of workerData) {
        (w.denorm_employer_ids || []).forEach(id => allEmployerIds.add(id));
        (w.denorm_ms_ids || []).forEach(id => allMsIds.add(id));
      }

      const [allEmployers, memberStatusOptions] = await Promise.all([
        storage.employers.getAllEmployers(),
        (async () => {
          const config = getOptionsType("worker-ms");
          return config ? config.getAll() : [];
        })(),
      ]);

      const employerNameMap = new Map<string, string>();
      for (const emp of allEmployers) {
        employerNameMap.set(emp.id, emp.name);
      }
      const memberStatusNameMap = new Map<string, string>();
      for (const ms of memberStatusOptions) {
        memberStatusNameMap.set(ms.id, ms.name);
      }

      const workerIdTypeRecords = await storage.workerIds.getWorkerIdsForListByWorkerIds(workerIds);
      const workerIdValueMap = new Map<string, string>();
      for (const wid of workerIdTypeRecords) {
        if (wid.typeId === typeId) {
          workerIdValueMap.set(wid.workerId, wid.value);
        }
      }

      const csvRows = [];
      for (const rawId of rawIds) {
        const workerId = idToWorkerMap.get(rawId);
        if (!workerId) continue;
        const w = workerMap.get(workerId);
        if (!w) continue;

        const msNames = (w.denorm_ms_ids || [])
          .map(id => memberStatusNameMap.get(id))
          .filter((n): n is string => !!n);

        const empNames = (w.denorm_employer_ids || [])
          .map(id => employerNameMap.get(id))
          .filter((n): n is string => !!n);

        csvRows.push({
          'ID': rawId,
          'First Name': w.given || '',
          'Last Name': w.family || '',
          'Email': w.email || '',
          'Phone': w.phone_number || '',
          'Street': w.address_street || '',
          'Address Line 2': w.address_street2 || '',
          'City': w.address_city || '',
          'State': w.address_state || '',
          'Postal Code': w.address_postal_code || '',
          'Member Status': msNames.join('; '),
          'Employer(s)': empNames.join('; '),
        });
      }

      const columns = [
        'ID', 'First Name', 'Last Name', 'Email', 'Phone',
        'Street', 'City', 'State', 'Postal Code',
        'Member Status', 'Employer(s)',
      ];

      const csv = stringify(csvRows, { header: true, columns });

      res.json({
        matched: matchedIds.length,
        unmatched: unmatchedIds.length,
        unmatchedIds,
        csv,
      });
    } catch (error) {
      console.error("Failed to export contacts:", error);
      res.status(500).json({ message: "Failed to export contacts" });
    }
  });

  // GET /api/workers - Get all workers
  app.get("/api/workers", requireAuth, requireAccess("worker.list"), async (req, res) => {
    try {
      const workers = await storage.workers.getAllWorkers();
      res.json(workers);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch workers" });
    }
  });

  // GET /api/workers/search - Search workers by name or ID
  app.get("/api/workers/search", requireAuth, requireAccess("worker.list"), async (req, res) => {
    try {
      const { q, limit: limitParam } = req.query;
      const query = typeof q === 'string' ? q.trim() : '';
      const limit = Math.min(parseInt(limitParam as string) || 10, 50);
      
      if (!query || query.length < 2) {
        res.json({ workers: [], total: 0 });
        return;
      }
      
      const result = await storage.workers.searchWorkers(query, limit);
      res.json(result);
    } catch (error) {
      console.error("Failed to search workers:", error);
      res.status(500).json({ message: "Failed to search workers" });
    }
  });

  // GET /api/workers/employers/summary - Get employer summary for all workers
  app.get("/api/workers/employers/summary", requireAuth, requireAccess("worker.list"), async (req, res) => {
    try {
      const workerEmployers = await storage.workers.getWorkersEmployersSummary();
      res.json(workerEmployers);
    } catch (error) {
      console.error("Failed to fetch worker employers:", error);
      res.status(500).json({ message: "Failed to fetch worker employers" });
    }
  });


  // GET /api/workers/:id - Get a specific worker (requires worker.view policy: staff or worker with matching email)
  app.get("/api/workers/:id", requireAccess('worker.view', req => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const worker = await storage.workers.getWorker(id);

      if (!worker) {
        res.status(404).json({ message: "Worker not found" });
        return;
      }

      // Fetch contact to get name fields
      const contact = await storage.contacts.getContact(worker.contactId);
      
      res.json({
        ...worker,
        firstName: contact?.given || null,
        lastName: contact?.family || null,
        displayName: contact?.displayName || null,
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch worker" });
    }
  });

  // POST /api/workers - Create a new worker (requires staff permission)
  app.post("/api/workers", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { name } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: "Worker name is required" });
      }
      const worker = await storage.workers.createWorker(name.trim());
      res.status(201).json(worker);
    } catch (error) {
      res.status(500).json({ message: "Failed to create worker" });
    }
  });

  // PUT /api/workers/:id - Update a worker's contact name, email, birth date, SSN, or gender
  // Email updates require staff permission; other fields allow worker self-service via worker.edit
  app.put("/api/workers/:id", requireAuth, async (req, res, next) => {
    const { email } = req.body;
    
    // Email updates are staff-only (emails shouldn't be self-service editable)
    if (email !== undefined) {
      return requirePermission("staff")(req, res, next);
    }
    
    // Other fields use worker.edit policy (allows staff or workers editing their own record)
    return requireAccess('worker.edit', (req: any) => req.params.id)(req, res, next);
  }, async (req, res) => {
    try {
      const { id } = req.params;
      const { name, nameComponents, email, birthDate, ssn, gender, genderNota } = req.body;
      
      // Handle email updates (staff only)
      if (email !== undefined) {
        const parsedEmail = contactEmailInput.safeParse(email);
        if (!parsedEmail.success) return res.status(400).json({ message: "Invalid email" });
        const worker = await storage.workers.updateWorkerContactEmail(id, parsedEmail.data);
        
        if (!worker) {
          res.status(404).json({ message: "Worker not found" });
          return;
        }
        
        res.json(worker);
      }
      // Handle birth date updates
      else if (birthDate !== undefined) {
        const worker = await storage.workers.updateWorkerContactBirthDate(id, birthDate);
        
        if (!worker) {
          res.status(404).json({ message: "Worker not found" });
          return;
        }
        
        res.json(worker);
      }
      // Handle SSN updates
      else if (ssn !== undefined) {
        try {
          const worker = await storage.workers.updateWorkerSSN(id, ssn);
          
          if (!worker) {
            res.status(404).json({ message: "Worker not found" });
            return;
          }

          res.json(worker);
        } catch (error: any) {
          if (error.message === "SSN already exists for another worker") {
            res.status(409).json({
              message: "This SSN is already assigned to another worker",
            });
            return;
          }
          throw error;
        }
      }
      // Handle gender updates
      else if (gender !== undefined || genderNota !== undefined) {
        const worker = await storage.workers.updateWorkerContactGender(id, gender, genderNota);

        if (!worker) {
          res.status(404).json({ message: "Worker not found" });
          return;
        }

        res.json(worker);
      }
      // Support both old format (name) and new format (nameComponents)
      else if (nameComponents) {
        // New format: name components
        const worker = await storage.workers.updateWorkerContactNameComponents(id, nameComponents);

        if (!worker) {
          res.status(404).json({ message: "Worker not found" });
          return;
        }

        res.json(worker);
      } else if (name && typeof name === "string" && name.trim()) {
        // Old format: simple name string (for backwards compatibility)
        const worker = await storage.workers.updateWorkerContactName(id, name.trim());

        if (!worker) {
          res.status(404).json({ message: "Worker not found" });
          return;
        }

        res.json(worker);
      } else {
        return res.status(400).json({
          message: "Worker name, name components, email, birth date, or SSN are required",
        });
      }
    } catch (error) {
      if (respondContactEmailError(res, error)) return;
      res.status(500).json({ message: "Failed to update worker" });
    }
  });

  // PATCH /api/workers/:id - Partially update a worker (requires staff permission)
  app.patch("/api/workers/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const { bargainingUnitId } = req.body;
      
      // Handle bargaining unit updates
      if (bargainingUnitId !== undefined) {
        // Validate bargainingUnitId - must be null/empty or a valid existing bargaining unit
        const normalizedId = bargainingUnitId && typeof bargainingUnitId === 'string' && bargainingUnitId.trim() 
          ? bargainingUnitId.trim() 
          : null;
        
        // If setting a bargaining unit, verify it exists
        if (normalizedId) {
          const bargainingUnit = await storage.bargainingUnits.getBargainingUnitById(normalizedId);
          if (!bargainingUnit) {
            res.status(400).json({ message: "Invalid bargaining unit ID" });
            return;
          }
        }

        const worker = await storage.workers.updateWorkerBargainingUnit(id, normalizedId);

        if (!worker) {
          res.status(404).json({ message: "Worker not found" });
          return;
        }

        res.json(worker);
        return;
      }

      res.status(400).json({ message: "No valid update fields provided" });
    } catch (error) {
      res.status(500).json({ message: "Failed to update worker" });
    }
  });

  registerWorkerDeleteRoute(app, requireAuth, requirePermissionOrAdmin);

  // Employer routes (protected with authentication and permissions)

  // GET /api/my-employers and GET /api/employers/lookup - Handlers live in
  // server/modules/employers/employers.ts; they enrich rows with companyName when
  // the employer.company component is enabled. Must be registered HERE, before the
  // legacy /api/employers/:id below, or Express captures "lookup" as :id.
  registerEmployerLookupRoutes(app, requireAuth);

  // GET /api/employers - Handler moved to server/modules/employers.ts
  // (the modular handler additionally enriches each row with companyId/companyName
  // when the employer.company component is enabled)

  // GET /api/employers/counts - modular handler lives in
  // server/modules/employers/employers.ts; must be registered BEFORE the
  // legacy /api/employers/:id below, or Express captures "counts" as :id.
  registerEmployerCountsRoute(app, requireAuth, requireAccess);

  // GET /api/employers/contact-indicators - Must be registered BEFORE /api/employers/:id
  // so it isn't matched as :id="contact-indicators". Returns one indicator per contact
  // per employer, keyed by employerId.
  app.get("/api/employers/contact-indicators", requireAuth, requireAccess('staff'), async (_req, res) => {
    try {
      const rows = await storage.employerContacts.getContactIndicatorsByEmployer();
      const byEmployer: Record<string, Array<{ contactId: string; contactName: string | null; contactTypeName: string | null; icon: string | null; hasActiveUser: boolean }>> = {};
      for (const row of rows) {
        (byEmployer[row.employerId] ??= []).push({
          contactId: row.contactId,
          contactName: row.contactName,
          contactTypeName: row.contactTypeName,
          icon: row.icon,
          hasActiveUser: row.hasActiveUser,
        });
      }
      res.json(byEmployer);
    } catch (error) {
      console.error("Failed to fetch employer contact indicators:", error);
      res.status(500).json({ message: "Failed to fetch employer contact indicators" });
    }
  });

  // GET /api/employers/:id - Get a specific employer (requires employer.steward.view policy)
  app.get("/api/employers/:id", requireAuth, requireAccess('employer.view', (req) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const employer = await storage.employers.getEmployer(id);
      
      if (!employer) {
        res.status(404).json({ message: "Employer not found" });
        return;
      }

      res.json(employer);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch employer" });
    }
  });

  // GET /api/employers/:employerId/workers - Get workers for an employer (requires employer.steward.view policy)
  app.get("/api/employers/:employerId/workers", requireAuth, requireAccess('employer.view', (req) => req.params.employerId), async (req, res) => {
    try {
      const { employerId } = req.params;
      
      // Verify employer exists
      const employer = await storage.employers.getEmployer(employerId);
      if (!employer) {
        res.status(404).json({ message: "Employer not found" });
        return;
      }

      const workers = await storage.employers.getEmployerWorkers(employerId);
      res.json(workers);
    } catch (error) {
      console.error("Failed to fetch employer workers:", error);
      res.status(500).json({ message: "Failed to fetch employer workers" });
    }
  });

  // POST /api/employers - Create a new employer (requires staff permission)
  app.post("/api/employers", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { name, isActive = true, typeId } = req.body;
      
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: "Employer name is required" });
      }

      const employer = await storage.employers.createEmployer({
        name: name.trim(),
        isActive: typeof isActive === "boolean" ? isActive : true,
        typeId: typeId || null,
      });

      res.status(201).json(employer);
    } catch (error: any) {
      res.status(500).json({ message: "Failed to create employer" });
    }
  });

  // PUT /api/employers/:id - Handler moved to server/modules/employers.ts
  // (the modular handler additionally supports companyId for the employer.company component)

  // DELETE /api/employers/:id - Delete an employer (requires staff permission)
  app.delete("/api/employers/:id", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { id } = req.params;
      const deleted = await storage.employers.deleteEmployer(id);
      
      if (!deleted) {
        res.status(404).json({ message: "Employer not found" });
        return;
      }

      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete employer" });
    }
  });
  // Register employer routes
  registerEmployerRoutes(app, requireAuth, requirePermission, requireAccess);

  // GET /api/contacts/by-email/:email - Get a contact by email (requires staff permission)
  app.get("/api/contacts/by-email/:email", requireAuth, requirePermission("staff"), async (req, res) => {
    try {
      const { email } = req.params;
      const contact = await storage.contacts.getContactByEmail(email);
      
      if (!contact) {
        res.status(404).json({ message: "Contact not found" });
        return;
      }
      
      res.json(contact);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch contact" });
    }
  });

  // GET /api/contacts/:id - Get a contact by ID (requires worker.view policy - staff or worker viewing own contact)
  app.get("/api/contacts/:id", requireAuth, requireAccess('worker.view', async (req) => {
    // Resolve the owning worker ID from the contact
    const contact = await storage.contacts.getContact(req.params.id);
    if (!contact) return undefined;
    const worker = await storage.workers.getWorkerByContactId(contact.id);
    return worker?.id;
  }), async (req, res) => {
    try {
      const { id } = req.params;
      const contact = await storage.contacts.getContact(id);
      
      if (!contact) {
        res.status(404).json({ message: "Contact not found" });
        return;
      }

      res.json(contact);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch contact" });
    }
  });

  // IMPORTANT: Register specific variable routes BEFORE generic variable routes
  // GET /api/variables/address_validation_config - Get address validation configuration
  app.get(
    "/api/variables/address_validation_config",
    requireAuth,
    async (req, res) => {
      try {
        const config = await addressValidationService.getConfig();
        res.json(config);
      } catch (error) {
        res.status(500).json({
          message: "Failed to fetch address validation configuration",
        });
      }
    },
  );

  // PUT /api/variables/address_validation_config - Update address validation configuration
  app.put("/api/variables/address_validation_config", requireAuth, requireAccess('admin'), async (req, res) => {
    try {
      // Basic validation for the configuration update
      const { mode, local, google } = req.body;
      
      if (!mode || (mode !== "local" && mode !== "google")) {
        return res.status(400).json({ message: "Invalid validation mode. Must be 'local' or 'google'." });
      }

      if (!local || typeof local.enabled !== "boolean") {
        return res.status(400).json({ message: "Invalid local configuration." });
      }

      if (!google || typeof google.enabled !== "boolean") {
        return res.status(400).json({ message: "Invalid google configuration." });
      }

      await addressValidationService.updateConfig(req.body);
      const updatedConfig = await addressValidationService.getConfig();
      res.json(updatedConfig);
    } catch (error) {
      res.status(500).json({
        message: "Failed to update address validation configuration",
      });
    }
  });

  // POST /api/geocode - Geocode an address
  app.post("/api/geocode", requireAuth, async (req, res) => {
    try {
      const { street, street2, city, state, postalCode, country } = req.body;

      const result = await addressValidationService.geocodeAddress({
        street: street || "",
        street2: street2 || "",
        city: city || "",
        state: state || "",
        postalCode: postalCode || "",
        country: country || "",
      });

      res.json(result);
    } catch (error) {
      if (sendIfMaintenanceRefusal(res, error)) return;
      res.status(500).json({
        success: false,
        error: "Failed to geocode address",
      });
    }
  });


  // Register generic variable management routes (MUST come after specific routes)
  registerVariableRoutes(app, requireAuth, requirePermission);
  registerAuthSettingsRoutes(app);
  registerEnvRoutes(app);
  registerDenormRoutes(app, requireAuth, requirePermission);

  // Register events routes
  registerEventsRoutes(app, requireAuth, requirePermission);

  // Register dispatch jobs routes
  registerDispatchJobsRoutes(app, requireAuth, requirePermission);
  registerDispatchJobEmployerContactsRoutes(app, requireAuth, requireAccess);

  // Register dispatch job groups routes
  registerDispatchJobGroupsRoutes(app, requireAuth, requirePermission);
  registerFacilityRoutes(app, requireAuth, requirePermission);
  registerContractRoutes(app, requireAuth, requirePermission);

  // Register dispatches routes
  registerDispatchesRoutes(app, requireAuth, requirePermission);

  // Register worker dispatch status routes (handles all access control internally)
  registerWorkerDispatchStatusRoutes(app, requireAuth, requireAccess);

  // Register worker dispatch DNC routes (handles all access control internally)

  // Register worker dispatch HFE routes (handles all access control internally)

  // Register worker dispatch EBA routes (handles all access control internally)

  // Register worker dispatch ASI routes (handles all access control internally)

  // Register worker bans routes (handles all access control internally)
  registerWorkerBansRoutes(app, requireAuth, requireAccess);

  // Register notes routes (staff-only, all record types)
  // Entity notes framework: register core contexts (components register
  // theirs at startup), then the generic routes.
  registerEntityNoteContexts();
  registerEntityNoteAreasCatalog();
  initEntityNotesDeleteCleanup();
  registerEntityNotesRoutes(app, requireAuth);

  // Register worker trust elections routes (handles all access control internally)


  // Register site-specific routes
  registerBtuCsgRoutes(app, requireAuth, requirePermission);
  registerBtuTerritoriesRoutes(app, requireAuth, requirePermission);
  registerBtuSchoolRoutes(app, requireAuth, requirePermission);

  // Register BTU Political Profile routes
  registerBtuPoliticalRoutes(app, requireAuth, requirePermission);

  for (const contribution of componentStartups) {
    contribution.registerRoutes?.(app, requireAuth, requirePermission, requireAccess);
  }


  // Register generic snapshots routes
  registerSnapshotsRoutes(app, requireAuth);


  // Register Web Service admin routes (clients, grants, credentials, IP rules)
  registerWebServiceAdminRoutes(app, requireAuth, requirePermission);

  // Register companies routes
  registerCompaniesRoutes(app, requireAuth);

  // Every logged table must be declared in the record history registry.
  // Asserted here, at the end of route registration, rather than beside the
  // entity metadata routes: a logging config is recorded as it is wired, and
  // the dispatch, ledger, contact and options modules wire theirs while
  // registering their own routes above. Anything wired later still than this
  // — a component's storage brought up on enable — is not visible from here
  // and is caught the next time the process starts with that component on.
  assertEntityMetadataRecordTablesComplete();

  // Declared after the assertion above, so the catalog can only ever be built
  // from a registry that has just been proven complete and self-consistent.
  registerRecordHistoryAreasCatalog();

  const httpServer = existingServer || createServer(app);

  // Restart & Reload admin endpoints (Task #1258). Registered here because
  // the restart handler needs the HTTP server handle in order to close it
  // before the process exits.
  {
    const { registerRestartRoutes } = await import("./modules/system/restart");
    registerRestartRoutes(app, httpServer);
  }

  return httpServer;
}
