import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import ts from "typescript";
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

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const PLUGIN_KIND_SCAN_ROOTS = ["server/plugins", "components"] as const;
const SKIPPED_DIR_NAMES = new Set(["node_modules", "dist", ".git", "tests", "__tests__", "test"]);
const TEST_FILE_PATTERN = /\.(test|spec)\.[cm]?tsx?$/;
const SOURCE_FILE_PATTERN = /\.[cm]?tsx?$/;

interface DeclaredPluginKind {
  kind: string;
  file: string;
  line: number;
}

interface UnresolvedPluginKindCall {
  file: string;
  line: number;
}

function walkSourceFiles(dirPath: string, out: string[]): void {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIR_NAMES.has(entry.name)) continue;
      walkSourceFiles(fullPath, out);
    } else if (
      entry.isFile() &&
      SOURCE_FILE_PATTERN.test(entry.name) &&
      !entry.name.endsWith(".d.ts") &&
      !TEST_FILE_PATTERN.test(entry.name)
    ) {
      out.push(fullPath);
    }
  }
}

function getPropertyNameText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return name.text;
  }
  return undefined;
}

function resolveStaticString(
  expr: ts.Expression,
  stringConsts: Map<string, string>,
): string | undefined {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text;
  }
  if (ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr) || ts.isParenthesizedExpression(expr)) {
    return resolveStaticString(expr.expression, stringConsts);
  }
  if (ts.isIdentifier(expr)) {
    return stringConsts.get(expr.text);
  }
  return undefined;
}

function isRegisterPluginKindCallee(expr: ts.Expression): boolean {
  if (ts.isIdentifier(expr)) return expr.text === "registerPluginKind";
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text === "registerPluginKind";
  return false;
}

function discoverDeclaredPluginKinds(): {
  declared: DeclaredPluginKind[];
  unresolved: UnresolvedPluginKindCall[];
} {
  const files: string[] = [];
  for (const root of PLUGIN_KIND_SCAN_ROOTS) {
    walkSourceFiles(path.join(REPO_ROOT, root), files);
  }
  files.sort();

  const declared: DeclaredPluginKind[] = [];
  const unresolved: UnresolvedPluginKindCall[] = [];

  for (const absPath of files) {
    const source = fs.readFileSync(absPath, "utf8");
    if (!source.includes("registerPluginKind")) continue;

    const relPath = path.relative(REPO_ROOT, absPath);
    const sourceFile = ts.createSourceFile(absPath, source, ts.ScriptTarget.Latest, true);

    const stringConsts = new Map<string, string>();
    for (const stmt of sourceFile.statements) {
      if (!ts.isVariableStatement(stmt)) continue;
      if ((stmt.declarationList.flags & ts.NodeFlags.Const) === 0) continue;
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer) {
          const val = resolveStaticString(decl.initializer, stringConsts);
          if (val !== undefined) stringConsts.set(decl.name.text, val);
        }
      }
    }

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && isRegisterPluginKindCallee(node.expression)) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
        const firstArg = node.arguments[0];
        let kind: string | undefined;

        if (firstArg && ts.isObjectLiteralExpression(firstArg)) {
          for (const prop of firstArg.properties) {
            if (ts.isPropertyAssignment(prop) && getPropertyNameText(prop.name) === "kind") {
              kind = resolveStaticString(prop.initializer, stringConsts);
              break;
            }
            if (ts.isShorthandPropertyAssignment(prop) && prop.name.text === "kind") {
              kind = stringConsts.get("kind");
              break;
            }
          }
        }

        if (kind && kind.trim().length > 0) {
          declared.push({ kind, file: relPath, line });
        } else {
          unresolved.push({ file: relPath, line });
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
  }

  return { declared, unresolved };
}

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

  it("registers and validates every registerPluginKind() declaration across server/plugins/ and components/", () => {
    const { declared, unresolved } = discoverDeclaredPluginKinds();

    expect(
      unresolved,
      `Found registerPluginKind() call(s) whose 'kind' could not be statically resolved: ${unresolved
        .map((u) => `${u.file}:${u.line}`)
        .join(", ")}`,
    ).toEqual([]);

    expect(declared.length).toBeGreaterThan(0);

    const seenDeclared = new Map<string, DeclaredPluginKind>();
    for (const item of declared) {
      const existing = seenDeclared.get(item.kind);
      expect(
        existing,
        `Duplicate registerPluginKind() declaration for '${item.kind}' at ${item.file}:${item.line} (already declared at ${existing?.file}:${existing?.line})`,
      ).toBeUndefined();
      seenDeclared.set(item.kind, item);
    }

    const registeredKinds = listPluginKindRegistrations().map((r) => r.kind);
    const registeredSet = new Set(registeredKinds);
    const missing = declared.filter((d) => !registeredSet.has(d.kind));
    expect(
      missing,
      `Plugin kind(s) declared via registerPluginKind() were not registered during the production catalog test run. ` +
        `Wire their initializer into tests/catalog/production-catalogs.test.ts (or the owning component's startup register() hook): ` +
        missing.map((m) => `${m.kind} (${m.file}:${m.line})`).join(", "),
    ).toEqual([]);

    const declaredKinds = declared.map((d) => d.kind).sort();
    expect([...registeredKinds].sort()).toEqual(declaredKinds);

    const catalogIds = new Set(vocabularies.map((v) => v.id));
    const pluginKindsVocab = vocabularies.find((v) => v.id === "plugin-kinds");
    expect(pluginKindsVocab).toBeDefined();
    const pluginKindsEntryIds = new Set(pluginKindsVocab?.entries.map((e) => e.id) ?? []);

    for (const item of declared) {
      expect(
        pluginKindsEntryIds.has(item.kind),
        `Declared plugin kind '${item.kind}' (${item.file}:${item.line}) is missing from the 'plugin-kinds' catalog`,
      ).toBe(true);
      expect(
        catalogIds.has(`${item.kind}-plugins`),
        `Declared plugin kind '${item.kind}' (${item.file}:${item.line}) is missing its '${item.kind}-plugins' catalog`,
      ).toBe(true);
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
