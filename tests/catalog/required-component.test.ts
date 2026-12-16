import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANONYMOUS_VIEWER,
  CATALOG_CORE_COMPONENT,
  clearCatalogComponentSource,
  getCatalogVocabulary,
  isCatalogCoreComponent,
  listCatalogsFor,
  readCatalog,
  readCatalogDeclaration,
  registerCatalog,
  resetCatalogRegistry,
  setCatalogComponentSource,
  type CatalogEntry,
  type ResolvedCatalogEntry,
} from "@shared/catalog";
import { toOptionsCatalogEntries } from "../../client/src/config/navigation-registry";
import { toPluginKindSummaries } from "../../client/src/plugins/_core/manifest";

describe("required catalog entry component", () => {
  const checkedComponents: string[] = [];

  function wireSource(enabled: Record<string, boolean>): void {
    clearCatalogComponentSource();
    setCatalogComponentSource({
      isEnabled: (id) => {
        checkedComponents.push(id);
        return enabled[id] ?? false;
      },
      getRevision: () => 1,
    });
  }

  beforeEach(() => {
    checkedComponents.length = 0;
    resetCatalogRegistry();
    clearCatalogComponentSource();
  });

  afterEach(() => {
    resetCatalogRegistry();
    clearCatalogComponentSource();
  });

  it("identifies the core component constant", () => {
    expect(CATALOG_CORE_COMPONENT).toBe("core");
    expect(isCatalogCoreComponent("core")).toBe(true);
    expect(isCatalogCoreComponent("ledger")).toBe(false);
    expect(isCatalogCoreComponent("")).toBe(false);
  });

  it("rejects entries with missing or blank component across offer, declaration, vocabulary, and index reads", () => {
    wireSource({ widgets: true });
    registerCatalog({
      id: "missing-component",
      label: "Missing Component",
      audience: "signed-out",
      entries: () => [{ id: "bad", name: "Bad" } as unknown as CatalogEntry],
    });
    registerCatalog({
      id: "blank-component",
      label: "Blank Component",
      audience: "signed-out",
      entries: () => [{ id: "blank", name: "Blank", component: "   " }],
    });

    expect(() => readCatalog("missing-component", ANONYMOUS_VIEWER)).toThrow(
      /entry 'bad' has no contributing component/,
    );
    expect(() => readCatalogDeclaration("missing-component", ANONYMOUS_VIEWER)).toThrow(
      /entry 'bad' has no contributing component/,
    );
    expect(() => getCatalogVocabulary("missing-component")).toThrow(
      /entry 'bad' has no contributing component/,
    );
    expect(() => readCatalog("blank-component", ANONYMOUS_VIEWER)).toThrow(
      /entry 'blank' has no contributing component/,
    );
    expect(() => listCatalogsFor(ANONYMOUS_VIEWER)).toThrow(
      /has no contributing component/,
    );
  });

  it("treats core entries as unconditionally enabled without querying the component source", () => {
    wireSource({ widgets: false });
    registerCatalog({
      id: "mixed",
      label: "Mixed",
      audience: "signed-out",
      entries: () => [
        { id: "always", name: "Always", component: CATALOG_CORE_COMPONENT },
        { id: "optional", name: "Optional", component: "widgets" },
      ],
    });

    const result = readCatalog("mixed", ANONYMOUS_VIEWER);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.catalog.entries).toEqual([
      { id: "always", name: "Always", component: "core" },
    ]);
    expect(checkedComponents).toEqual(["widgets"]);

    const vocab = getCatalogVocabulary("mixed");
    expect(vocab?.entries).toEqual([
      { id: "always", name: "Always", component: "core" },
      { id: "optional", name: "Optional", component: "widgets" },
    ]);
  });

  it("still fails closed when the component source is unwired, even for core-only catalogs", () => {
    registerCatalog({
      id: "core-only",
      label: "Core Only",
      audience: "signed-out",
      entries: () => [{ id: "always", name: "Always", component: CATALOG_CORE_COMPONENT }],
    });

    expect(() => readCatalog("core-only", ANONYMOUS_VIEWER)).toThrow(
      /component source is not wired/,
    );
  });

  it("maps client options-lists and plugin-kinds consumers without gating core entries", () => {
    const optionEntries: ResolvedCatalogEntry[] = [
      {
        id: "gender",
        name: "Gender",
        component: CATALOG_CORE_COMPONENT,
        detail: { pluralName: "Genders", bespokePath: null },
      },
      {
        id: "event-type",
        name: "Event Type",
        component: "event",
        detail: { pluralName: "Event Types", bespokePath: "/config/event-types" },
      },
    ];
    const mappedOptions = toOptionsCatalogEntries(optionEntries);
    expect(mappedOptions[0]).not.toHaveProperty("requiredComponent");
    expect(mappedOptions[1].requiredComponent).toBe("event");

    const kindEntries: ResolvedCatalogEntry[] = [
      {
        id: "dashboard",
        name: "Dashboard",
        component: CATALOG_CORE_COMPONENT,
        detail: { configurable: true },
      },
      {
        id: "charge",
        name: "Charge",
        component: "ledger",
        detail: { configurable: true },
      },
    ];
    const mappedKinds = toPluginKindSummaries(kindEntries);
    expect(mappedKinds[0]).not.toHaveProperty("requiredComponent");
    expect(mappedKinds[1].requiredComponent).toBe("ledger");
  });
});
