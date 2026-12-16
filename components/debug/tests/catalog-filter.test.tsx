// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogSummary, ResolvedCatalog } from "@shared/catalog";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "admin" } }),
}));

vi.mock("@/contexts/PageTitleContext", () => ({
  usePageTitle: () => {},
}));

import CatalogsConfigPage from "../client/src/pages/catalogs";
import CatalogDetailConfigPage from "../client/src/pages/catalog-detail";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

async function settle() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function find(testId: string) {
  return document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
}

async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function mockFetchJson(payload: unknown, ok = true, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok,
      status,
      json: async () => payload,
    }),
  );
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  client.clear();
  container.remove();
  vi.unstubAllGlobals();
});

describe("CatalogsConfigPage filtering", () => {
  const sampleCatalogs: CatalogSummary[] = [
    {
      id: "zeta-items",
      label: "Zeta Items",
      description: "Final catalog in list",
      audience: "gated",
      tier: "public",
      entryCount: 3,
    },
    {
      id: "alpha-second",
      label: "Alpha",
      description: "Second alpha entry",
      audience: "signed-in",
      tier: "public",
      entryCount: 1,
    },
    {
      id: "alpha-first",
      label: "Alpha",
      description: "Contains unique token needle",
      audience: "signed-out",
      tier: "public",
      entryCount: 2,
    },
  ];

  async function renderCatalogs() {
    const loc = memoryLocation({ path: "/config/catalogs" });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Router hook={loc.hook}>
            <CatalogsConfigPage />
          </Router>
        </QueryClientProvider>,
      );
    });
  }

  it("keeps alphabetical ordering, filters by label, ID, and description, and shows empty-match state", async () => {
    mockFetchJson({ catalogs: sampleCatalogs });
    await renderCatalogs();
    await settle();

    const orderedIds = () =>
      [...document.querySelectorAll<HTMLAnchorElement>('[data-testid^="link-catalog-"]')].map(
        (el) => ({
          id: el.getAttribute("data-testid")!.replace("link-catalog-", ""),
          href: el.getAttribute("href"),
        }),
      );

    expect(orderedIds()).toEqual([
      { id: "alpha-first", href: "/config/catalogs/alpha-first" },
      { id: "alpha-second", href: "/config/catalogs/alpha-second" },
      { id: "zeta-items", href: "/config/catalogs/zeta-items" },
    ]);
    expect(find("text-catalogs-count")?.textContent).toContain("Showing 3 of 3 catalogs");

    const input = find("input-filter-catalogs") as HTMLInputElement;

    // Match by label (case-insensitive, preserves order)
    await typeInto(input, "  ALPHA ");
    expect(orderedIds().map((x) => x.id)).toEqual(["alpha-first", "alpha-second"]);
    expect(find("text-catalogs-count")?.textContent).toContain("Showing 2 of 3 catalogs");

    // Match by ID
    await typeInto(input, "zeta-items");
    expect(orderedIds().map((x) => x.id)).toEqual(["zeta-items"]);

    // Match by description
    await typeInto(input, "NEEDLE");
    expect(orderedIds().map((x) => x.id)).toEqual(["alpha-first"]);

    // Empty-match state
    await typeInto(input, "no-such-catalog");
    expect(orderedIds()).toEqual([]);
    expect(find("text-no-matching-catalogs")?.textContent).toContain(
      'No catalogs match "no-such-catalog".',
    );
    expect(find("text-no-catalogs")).toBeNull();

    // Clear filter restores full sorted list
    await act(async () => {
      find("button-clear-catalogs-filter")!.click();
    });
    expect(input.value).toBe("");
    expect(orderedIds().map((x) => x.id)).toEqual(["alpha-first", "alpha-second", "zeta-items"]);
  });

  it("preserves loading, error, and empty-list states", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    await renderCatalogs();
    expect(find("loading-catalogs")).not.toBeNull();
    expect(find("input-filter-catalogs")).toBeNull();

    mockFetchJson({ message: "Boom" }, false, 500);
    client.clear();
    await renderCatalogs();
    await settle();
    expect(find("error-catalogs")?.textContent).toContain("Boom");
    expect(find("input-filter-catalogs")).toBeNull();

    mockFetchJson({ catalogs: [] });
    client.clear();
    await renderCatalogs();
    await settle();
    expect(find("text-no-catalogs")).not.toBeNull();
    expect(find("input-filter-catalogs")).toBeNull();
  });
});

describe("CatalogDetailConfigPage filtering", () => {
  const sampleCatalog: ResolvedCatalog = {
    id: "permissions",
    label: "Permissions",
    description: "All declared permissions",
    audience: "gated",
    tier: "public",
    entries: [
      {
        id: "ledger.read",
        name: "Read Ledger",
        description: "View financial balances",
        component: "ledger",
      },
      {
        id: "worker.edit",
        name: "Edit Workers",
        description: "Modify worker directory records",
        component: "workers",
      },
      {
        id: "core.health",
        name: "Core Health",
        description: "Inspect deployment status",
        component: "core",
      },
    ],
  };

  async function renderDetail(path = "/config/catalogs/permissions") {
    const loc = memoryLocation({ path });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Router hook={loc.hook}>
            <Route path="/config/catalogs/:catalogId" component={CatalogDetailConfigPage} />
          </Router>
        </QueryClientProvider>,
      );
    });
    return loc;
  }

  it("filters entries by name, ID, description, and component while keeping order and empty-match state", async () => {
    mockFetchJson({ catalog: sampleCatalog });
    await renderDetail();
    await settle();

    const entryIds = () =>
      [...document.querySelectorAll<HTMLElement>('[data-testid^="card-entry-"]')].map((el) =>
        el.getAttribute("data-testid")!.replace("card-entry-", ""),
      );

    expect(entryIds()).toEqual(["core.health", "worker.edit", "ledger.read"]);
    expect(find("link-back-to-catalogs")).not.toBeNull();
    expect(find("text-catalog-entries-count")?.textContent).toContain("Showing 3 of 3 entries");

    const input = find("input-filter-catalog-entries") as HTMLInputElement;

    // Match by name
    await typeInto(input, "core health");
    expect(entryIds()).toEqual(["core.health"]);

    // Match by ID
    await typeInto(input, "worker.edit");
    expect(entryIds()).toEqual(["worker.edit"]);

    // Match by description
    await typeInto(input, "financial balances");
    expect(entryIds()).toEqual(["ledger.read"]);

    // Match by owning component
    await typeInto(input, "WORKERS");
    expect(entryIds()).toEqual(["worker.edit"]);

    // Empty-match state
    await typeInto(input, "missing-entry");
    expect(entryIds()).toEqual([]);
    expect(find("text-no-matching-entries")?.textContent).toContain(
      'No entries match "missing-entry".',
    );
    expect(find("text-no-entries")).toBeNull();

    // Clear filter restores all entries in alphabetical order
    await act(async () => {
      find("button-clear-catalog-entries-filter")!.click();
    });
    expect(entryIds()).toEqual(["core.health", "worker.edit", "ledger.read"]);
  });

  it("resets filter when navigating to another catalog", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => ({
        ok: true,
        status: 200,
        json: async () => ({
          catalog: url.includes("second")
            ? {
                ...sampleCatalog,
                id: "second",
                label: "Second Catalog",
                entries: [{ id: "second.one", name: "Second One" }],
              }
            : sampleCatalog,
        }),
      })),
    );

    const loc = await renderDetail("/config/catalogs/permissions");
    await settle();

    const input = find("input-filter-catalog-entries") as HTMLInputElement;
    await typeInto(input, "ledger");
    expect(input.value).toBe("ledger");

    await act(async () => {
      loc.navigate("/config/catalogs/second");
    });
    await settle();

    const nextInput = find("input-filter-catalog-entries") as HTMLInputElement;
    expect(nextInput.value).toBe("");
    expect(find("card-entry-second.one")).not.toBeNull();
  });

  it("preserves loading, error, and empty-entries states", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    await renderDetail();
    expect(find("loading-catalog")).not.toBeNull();
    expect(find("input-filter-catalog-entries")).toBeNull();

    mockFetchJson({ message: "Denied" }, false, 403);
    client.clear();
    await renderDetail();
    await settle();
    expect(find("error-catalog")?.textContent).toContain("Denied");
    expect(find("input-filter-catalog-entries")).toBeNull();

    mockFetchJson({ catalog: { ...sampleCatalog, entries: [] } });
    client.clear();
    await renderDetail();
    await settle();
    expect(find("text-no-entries")).not.toBeNull();
    expect(find("input-filter-catalog-entries")).toBeNull();
  });
});
