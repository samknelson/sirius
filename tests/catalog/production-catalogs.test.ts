import http from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CatalogViewer, CatalogVocabulary } from "@shared/catalog";

vi.mock("../../server/storage/db", () => ({
  driverKind: "pg",
  pool: {
    query: vi.fn(),
    connect: vi.fn(),
    on: vi.fn(),
    end: vi.fn(),
  },
  db: {},
  registerPoolCheckoutInitializer: vi.fn(),
  createInfrastructurePool: vi.fn(() => ({
    query: vi.fn(),
    connect: vi.fn(),
    on: vi.fn(),
    end: vi.fn(),
  })),
  getDatabaseIdentity: vi.fn(() => ({})),
  databaseSourceInfo: {},
}));

vi.mock("../../server/services/component/cache", () => ({
  isComponentEnabledSync: () => true,
  getComponentCacheRevision: () => 1,
  onComponentCacheChange: () => () => {},
  isComponentCacheLoaded: () => true,
  updateComponentCache: vi.fn(),
  loadComponentCache: vi.fn(),
}));

vi.mock("../../server/logger", () => {
  const noopLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    http: vi.fn(),
    isLevelEnabled: () => false,
  };
  return {
    logger: noopLogger,
    storageLogger: noopLogger,
  };
});

// Importing server/app-init.ts executes all startup side-effect imports
// (core alter hooks, charge plugins, wc-vendors, access-policies loader, etc.).
await import("../../server/app-init");

const {
  CATALOG_CORE_COMPONENT,
  clearCatalogComponentSource,
  closeCatalogRegistration,
  isCatalogRegistrationClosed,
  listCatalogsFor,
  listCatalogVocabularies,
  readCatalog,
  readCatalogDeclaration,
  setCatalogComponentSource,
} = await import("@shared/catalog");
const { alterHooks } = await import("@shared/alter");
const { registerAlterCatalog } = await import("@shared/alter/catalog");
const { getComponentById } = await import("@shared/components");
const { initializePermissions } = await import("@shared/permissions");
const { componentStartups } = await import("../../server/generated/component-startups");
const { registerBtuPoliticalCommsCompliance } = await import(
  "../../server/storage/sitespecific/btu/political/comms-compliance"
);
const { setMetadataComponentGate } = await import(
  "../../server/storage/entity-metadata-component-gate"
);
const { initializeDispatchEligSystem } = await import(
  "../../server/plugins/dispatch/eligibility"
);
const { initializeWorkerBanSystem } = await import("../../server/plugins/worker-bans");
const { registerDashboardPluginSystem } = await import("../../server/plugins/dashboard");
const { initializeClientInjectionPluginSystem } = await import(
  "../../server/plugins/client-injection"
);
const { initializeEventNotifierPluginSystem } = await import(
  "../../server/plugins/event-notifier"
);
const { initializeQuicksearchPluginSystem } = await import(
  "../../server/plugins/quicksearch"
);
const { registerChargePluginKind } = await import("../../server/plugins/ledger/charge");
const { registerWcVendorPluginKind } = await import("../../server/plugins/wc-vendors");
const { initializeWebServiceSystem } = await import("../../server/plugins/web-service");
const { initializeCronPluginSystem } = await import("../../server/plugins/system/cron");
const { initializeOneoffPluginSystem } = await import("../../server/plugins/system/oneoff");
const { initializeDenormPluginSystem } = await import("../../server/plugins/system/denorm");
const { initializeWorkerListPluginSystem } = await import(
  "../../server/plugins/worker-list"
);
const { initializeDataRetentionPluginSystem } = await import(
  "../../server/plugins/system/data-retention"
);
const { initializeSystemStatusPluginSystem } = await import(
  "../../server/plugins/system/status"
);
const { initializeWizardPluginSystem } = await import("../../server/plugins/wizards");
const { initializeMenuPluginSystem } = await import("../../server/plugins/menu");
const { initializeTokenPluginSystem } = await import("../../server/plugins/tokens");
const { initializeFloodPluginSystem } = await import("../../server/plugins/system/flood");
const { registerRoutes } = await import("../../server/routes");
const { registerPluginCatalogs } = await import("../../server/plugins/_core/catalogs");
const { listPluginKindRegistrations } = await import("../../server/plugins/_core/kinds");

const ADMIN_VIEWER: CatalogViewer = {
  authenticated: true,
  hasPermission: () => true,
};

let vocabularies: CatalogVocabulary[] = [];

beforeAll(async () => {
  for (const contribution of componentStartups) {
    await contribution.register?.();
  }
  registerBtuPoliticalCommsCompliance();
  initializePermissions();

  setCatalogComponentSource({
    isEnabled: () => true,
    getRevision: () => 1,
  });
  setMetadataComponentGate(() => true);

  alterHooks.close({
    isKnown: (id) => getComponentById(id) !== undefined,
    isEnabled: async () => true,
    isEnabledSync: () => true,
  });
  registerAlterCatalog();

  initializeDispatchEligSystem();
  initializeWorkerBanSystem();
  registerDashboardPluginSystem();
  initializeClientInjectionPluginSystem();
  initializeEventNotifierPluginSystem();
  initializeQuicksearchPluginSystem();
  registerChargePluginKind();
  registerWcVendorPluginKind();
  initializeWebServiceSystem();
  initializeCronPluginSystem();
  initializeOneoffPluginSystem();
  initializeDenormPluginSystem();
  initializeWorkerListPluginSystem();
  initializeDataRetentionPluginSystem();
  initializeSystemStatusPluginSystem();
  initializeWizardPluginSystem();
  initializeMenuPluginSystem();
  initializeTokenPluginSystem();
  initializeFloodPluginSystem();

  const app = express();
  const server = http.createServer(app);
  await registerRoutes(app, server);

  registerPluginCatalogs();
  closeCatalogRegistration();

  vocabularies = listCatalogVocabularies();
});

afterAll(() => {
  clearCatalogComponentSource();
});

describe("production catalog registration and validation", () => {
  it("closes registration and produces a valid vocabulary for every registered catalog", () => {
    expect(isCatalogRegistrationClosed()).toBe(true);
    expect(vocabularies.length).toBeGreaterThan(0);

    const catalogIds = vocabularies.map((v) => v.id);
    expect(catalogIds).toEqual(
      expect.arrayContaining([
        "alter-hooks",
        "alter-hook-implementations",
        "entity-file-areas",
        "plugin-kinds",
        "system-service-roles",
        "access-policies",
        "options-lists",
        "terminology",
        "token-contexts",
        "entity-note-areas",
        "record-history-areas",
      ]),
    );

    for (const registration of listPluginKindRegistrations()) {
      expect(catalogIds).toContain(`${registration.kind}-plugins`);
    }
  });

  it("ensures every entry across all production catalogs has a valid non-blank id, name, and known component", () => {
    let totalEntries = 0;

    for (const vocab of vocabularies) {
      const seenIds = new Set<string>();

      for (const entry of vocab.entries) {
        totalEntries += 1;

        expect(
          typeof entry.id === "string" && entry.id.trim().length > 0,
          `Catalog '${vocab.id}' produced an entry with a blank id`,
        ).toBe(true);
        expect(
          seenIds.has(entry.id),
          `Catalog '${vocab.id}' produced duplicate entry id '${entry.id}'`,
        ).toBe(false);
        seenIds.add(entry.id);

        expect(
          typeof entry.name === "string" && entry.name.trim().length > 0,
          `Catalog '${vocab.id}' entry '${entry.id}' has a blank name`,
        ).toBe(true);

        expect(
          typeof entry.component === "string" && entry.component.trim().length > 0,
          `Catalog '${vocab.id}' entry '${entry.id}' has a blank component`,
        ).toBe(true);

        expect(
          entry.component === CATALOG_CORE_COMPONENT ||
            getComponentById(entry.component) !== undefined,
          `Catalog '${vocab.id}' entry '${entry.id}' references unknown component '${entry.component}'`,
        ).toBe(true);
      }
    }

    expect(totalEntries).toBeGreaterThan(0);
  });

  it("resolves every production catalog cleanly through index, offer, and declaration reads", () => {
    const summaries = listCatalogsFor(ADMIN_VIEWER);
    expect(summaries.map((s) => s.id)).toEqual(vocabularies.map((v) => v.id));

    for (const vocab of vocabularies) {
      const summary = summaries.find((s) => s.id === vocab.id);
      expect(summary?.entryCount).toBe(vocab.entries.length);

      const offer = readCatalog(vocab.id, ADMIN_VIEWER);
      expect(offer.ok, `readCatalog('${vocab.id}') failed`).toBe(true);
      if (!offer.ok) continue;

      const declaration = readCatalogDeclaration(vocab.id, ADMIN_VIEWER);
      expect(declaration.ok, `readCatalogDeclaration('${vocab.id}') failed`).toBe(true);
      if (!declaration.ok) continue;

      expect(declaration.catalog.entries.length).toBe(vocab.entries.length);
      expect(offer.catalog.entries.length).toBe(vocab.entries.length);
      expect(() => JSON.stringify(offer.catalog)).not.toThrow();
      expect(() => JSON.stringify(declaration.catalog)).not.toThrow();
    }
  });
});
