// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResolvedCatalog } from "@shared/catalog";

const { paramsState, queryState } = vi.hoisted(() => ({
  paramsState: { catalogId: "permissions" },
  queryState: {
    data: undefined as { catalog: ResolvedCatalog } | undefined,
    isLoading: false,
    isError: false,
    error: null as Error | null,
  },
}));

vi.mock("wouter", () => ({
  useParams: () => ({ catalogId: paramsState.catalogId }),
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/contexts/PageTitleContext", () => ({
  usePageTitle: vi.fn(),
}));

vi.mock("@/hooks/useCatalogQuery", () => ({
  AUDIENCE_LABEL: {
    "signed-out": "Anyone",
    "signed-in": "Anyone signed in",
    gated: "By permission",
  },
  useCatalogQuery: () => queryState,
}));

import CatalogDetailConfigPage from "../client/src/pages/catalog-detail";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;

async function renderPage() {
  await act(async () => {
    root.render(<CatalogDetailConfigPage />);
  });
}

function find(testId: string) {
  return document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
}

function visibleEntryIds() {
  return [...document.querySelectorAll<HTMLElement>('[data-testid^="card-entry-"]')].map((el) =>
    el.getAttribute("data-testid")!.replace("card-entry-", ""),
  );
}

async function setFilter(value: string) {
  const input = find("input-filter-catalog-entries") as HTMLInputElement;
  expect(input).not.toBeNull();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function makeCatalog(overrides: Partial<ResolvedCatalog> = {}): ResolvedCatalog {
  return {
    id: "permissions",
    label: "Permissions",
    description: "Permissions declared by the application.",
    audience: "gated",
    tier: "public",
    entries: [
      {
        id: "worker.edit",
        name: "Edit Workers",
        description: "Modify worker directory records.",
        component: "worker",
      },
      {
        id: "admin.audit",
        name: "Audit Access",
        description: "Inspect compliance history.",
        component: "core",
        detail: { scope: "global" },
      },
      {
        id: "ledger.post",
        name: "Post Ledger Entry",
        description: "Create financial transactions.",
        component: "ledger",
        restricted: { defaultLimit: 500 },
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  paramsState.catalogId = "permissions";
  queryState.data = undefined;
  queryState.isLoading = false;
  queryState.isError = false;
  queryState.error = null;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

describe("CatalogDetailConfigPage filtering", () => {
  it("filters sorted entries by name, ID, description, and component without mutating query data", async () => {
    const catalog = makeCatalog();
    const originalOrder = catalog.entries.map((e) => e.id);
    queryState.data = { catalog };

    await renderPage();

    expect(visibleEntryIds()).toEqual(["admin.audit", "worker.edit", "ledger.post"]);
    expect(find("text-catalog-entries-count")?.textContent).toBe("Showing 3 of 3 entries");
    expect(find("component-admin.audit")?.textContent).toBe("core");
    expect(find("component-worker.edit")?.textContent).toBe("worker");
    expect(find("component-ledger.post")?.textContent).toBe("ledger");

    // Match by name (case-insensitive, surrounding whitespace)
    await setFilter("  edit workers ");
    expect(visibleEntryIds()).toEqual(["worker.edit"]);
    expect(find("text-catalog-entries-count")?.textContent).toBe("Showing 1 of 3 entries");

    // Match by ID
    await setFilter("admin.audit");
    expect(visibleEntryIds()).toEqual(["admin.audit"]);

    // Match by description
    await setFilter("financial transactions");
    expect(visibleEntryIds()).toEqual(["ledger.post"]);

    // Match by component badge (optional component and core)
    await setFilter("LEDGER");
    expect(visibleEntryIds()).toEqual(["ledger.post"]);

    await setFilter("CORE");
    expect(visibleEntryIds()).toEqual(["admin.audit"]);

    // Query data was never mutated
    expect(catalog.entries.map((e) => e.id)).toEqual(originalOrder);
  });

  it("shows a distinct empty-filter state and allows clearing back to all entries", async () => {
    queryState.data = { catalog: makeCatalog() };
    await renderPage();

    await setFilter("no-such-entry");
    expect(visibleEntryIds()).toEqual([]);
    expect(find("text-no-matching-entries")).not.toBeNull();
    expect(find("text-no-matching-entries")?.textContent).toContain('No entries match');
    expect(find("text-no-entries")).toBeNull();
    expect(find("text-catalog-entries-count")?.textContent).toBe("Showing 0 of 3 entries");

    await act(async () => {
      find("button-clear-filter")!.click();
    });
    expect(visibleEntryIds()).toEqual(["admin.audit", "worker.edit", "ledger.post"]);
    expect(find("text-no-matching-entries")).toBeNull();
  });

  it("hides the filter input when the catalog offers no entries", async () => {
    queryState.data = { catalog: makeCatalog({ entries: [] }) };
    await renderPage();

    expect(find("input-filter-catalog-entries")).toBeNull();
    expect(find("text-no-entries")).not.toBeNull();
    expect(find("text-no-matching-entries")).toBeNull();
  });

  it("preserves loading, error, and restricted-detail displays", async () => {
    queryState.isLoading = true;
    await renderPage();
    expect(find("loading-catalog")).not.toBeNull();
    expect(find("input-filter-catalog-entries")).toBeNull();

    queryState.isLoading = false;
    queryState.isError = true;
    queryState.error = new Error("Forbidden");
    await renderPage();
    expect(find("error-catalog")).not.toBeNull();
    expect(find("error-catalog")?.textContent).toContain("Forbidden");
    expect(find("input-filter-catalog-entries")).toBeNull();

    queryState.isError = false;
    queryState.error = null;
    queryState.data = { catalog: makeCatalog({ tier: "restricted" }) };
    await renderPage();
    expect(find("badge-tier")).not.toBeNull();
    await setFilter("ledger");
    expect(visibleEntryIds()).toEqual(["ledger.post"]);
    expect(find("restricted-ledger.post")).not.toBeNull();
    expect(find("restricted-ledger.post")?.textContent).toContain("500");
  });

  it("resets the filter when switching to another catalog", async () => {
    queryState.data = { catalog: makeCatalog() };
    await renderPage();

    await setFilter("ledger");
    expect(visibleEntryIds()).toEqual(["ledger.post"]);

    paramsState.catalogId = "plugins";
    queryState.data = {
      catalog: makeCatalog({
        id: "plugins",
        label: "Plugins",
        entries: [{ id: "alpha", name: "Alpha Plugin", component: "core" }],
      }),
    };
    await renderPage();

    expect((find("input-filter-catalog-entries") as HTMLInputElement).value).toBe("");
    expect(visibleEntryIds()).toEqual(["alpha"]);
  });
});
