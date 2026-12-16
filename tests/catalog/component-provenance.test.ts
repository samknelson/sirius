import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CATALOG_CORE_COMPONENT,
  clearCatalogComponentSource,
  getCatalogVocabulary,
  readCatalog,
  readCatalogDeclaration,
  resetCatalogRegistry,
  setCatalogComponentSource,
  type CatalogViewer,
} from "@shared/catalog";
import { TERMINOLOGY_CATALOG } from "@shared/catalog-ids";
import { getComponentById } from "@shared/components";
import {
  RECORD_HISTORY_AREAS_CATALOG,
  registerRecordHistoryAreasCatalog,
} from "../../server/storage/entity-metadata-record-catalog";
import { registerTerminologyCatalog } from "../../server/modules/terminology-catalog";
import { componentMetadataContexts } from "../../server/generated/component-metadata";

const adminViewer: CatalogViewer = {
  authenticated: true,
  hasPermission: (permission) => permission === "admin",
};

describe("catalog component provenance for record-history-areas and terminology", () => {
  beforeEach(() => {
    resetCatalogRegistry();
    clearCatalogComponentSource();
    registerRecordHistoryAreasCatalog();
    registerTerminologyCatalog();
  });

  afterEach(() => {
    resetCatalogRegistry();
    clearCatalogComponentSource();
  });

  it("reports true owning components for optional-feature tables in record-history-areas", () => {
    const vocab = getCatalogVocabulary(RECORD_HISTORY_AREAS_CATALOG);
    expect(vocab).toBeDefined();
    if (!vocab) return;

    const byId = new Map(vocab.entries.map((entry) => [entry.id, entry.component]));

    // Optional-component tables declared in coreMetadataContexts
    expect(byId.get("bargaining_units")).toBe("bargainingunits");
    expect(byId.get("companies")).toBe("employer.company");
    expect(byId.get("employer_companies")).toBe("employer.company");
    expect(byId.get("dispatch_jobs")).toBe("dispatch");
    expect(byId.get("dispatches")).toBe("dispatch");
    expect(byId.get("dispatch_job_employer_contacts")).toBe("dispatch");
    expect(byId.get("worker_bans")).toBe("dispatch");
    expect(byId.get("dispatch_job_facility")).toBe("dispatch.facility");
    expect(byId.get("dispatch_job_group")).toBe("dispatch.job_group");
    expect(byId.get("events")).toBe("event");
    expect(byId.get("facilities")).toBe("facility");
    expect(byId.get("ledger_accounts")).toBe("ledger");
    expect(byId.get("ledger_paymentmethods")).toBe("ledger");
    expect(byId.get("ledger_payments")).toBe("ledger");
    expect(byId.get("sitespecific_btu_csg")).toBe("sitespecific.btu");
    expect(byId.get("sitespecific_btu_employer_map")).toBe("sitespecific.btu");
    expect(byId.get("sitespecific_btu_political_officials")).toBe("sitespecific.btu.political");

    // Every component-contributed metadata context must carry an optional component, never core
    for (const contextId of Object.keys(componentMetadataContexts)) {
      const component = byId.get(contextId);
      expect(component, `component metadata context '${contextId}'`).toBeDefined();
      expect(component, `component metadata context '${contextId}'`).not.toBe(CATALOG_CORE_COMPONENT);
    }

    // Representative core tables remain core
    expect(byId.get("workers")).toBe(CATALOG_CORE_COMPONENT);
    expect(byId.get("employers")).toBe(CATALOG_CORE_COMPONENT);
    expect(byId.get("contacts")).toBe(CATALOG_CORE_COMPONENT);
    expect(byId.get("users")).toBe(CATALOG_CORE_COMPONENT);

    // Every non-core component ID resolves to a registered component
    for (const entry of vocab.entries) {
      if (entry.component !== CATALOG_CORE_COMPONENT) {
        expect(
          getComponentById(entry.component),
          `record-history-areas entry '${entry.id}' references unknown component '${entry.component}'`,
        ).toBeDefined();
      }
    }
  });

  it("filters record-history-areas offers by component enablement while keeping declarations complete", () => {
    setCatalogComponentSource({
      isEnabled: (id) => id === "dispatch" || id === "ledger",
      getRevision: () => 1,
    });

    const offer = readCatalog(RECORD_HISTORY_AREAS_CATALOG, adminViewer);
    expect(offer.ok).toBe(true);
    if (!offer.ok) return;

    const offerById = new Map(offer.catalog.entries.map((entry) => [entry.id, entry.component]));
    expect(offerById.get("workers")).toBe(CATALOG_CORE_COMPONENT);
    expect(offerById.get("dispatch_jobs")).toBe("dispatch");
    expect(offerById.get("ledger_accounts")).toBe("ledger");
    expect(offerById.has("events")).toBe(false);
    expect(offerById.has("sitespecific_btu_csg")).toBe(false);
    expect(offerById.has("grievances")).toBe(false);

    const declaration = readCatalogDeclaration(RECORD_HISTORY_AREAS_CATALOG, adminViewer);
    expect(declaration.ok).toBe(true);
    if (!declaration.ok) return;

    const declById = new Map(declaration.catalog.entries.map((entry) => [entry.id, entry.component]));
    expect(declById.get("events")).toBe("event");
    expect(declById.get("sitespecific_btu_csg")).toBe("sitespecific.btu");
    expect(declById.get("grievances")).toBe("grievance");
  });

  it("reports true owning components for optional-feature terms in terminology", () => {
    const vocab = getCatalogVocabulary(TERMINOLOGY_CATALOG);
    expect(vocab).toBeDefined();
    if (!vocab) return;

    const byId = new Map(vocab.entries.map((entry) => [entry.id, entry.component]));
    expect(byId.get("worker")).toBe(CATALOG_CORE_COMPONENT);
    expect(byId.get("employer")).toBe(CATALOG_CORE_COMPONENT);
    expect(byId.get("steward")).toBe("worker.steward");
    expect(byId.get("seniorityDate")).toBe("dispatch");

    for (const entry of vocab.entries) {
      if (entry.component !== CATALOG_CORE_COMPONENT) {
        expect(
          getComponentById(entry.component),
          `terminology entry '${entry.id}' references unknown component '${entry.component}'`,
        ).toBeDefined();
      }
    }

    setCatalogComponentSource({
      isEnabled: (id) => id === "dispatch",
      getRevision: () => 1,
    });

    const offer = readCatalog(TERMINOLOGY_CATALOG, adminViewer);
    expect(offer.ok).toBe(true);
    if (!offer.ok) return;

    expect(offer.catalog.entries.map((entry) => [entry.id, entry.component])).toEqual([
      ["worker", CATALOG_CORE_COMPONENT],
      ["employer", CATALOG_CORE_COMPONENT],
      ["seniorityDate", "dispatch"],
    ]);
  });
});
