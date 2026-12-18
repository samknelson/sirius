// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiRequestMock = vi.fn();
let currentItemId = "rev-2";

vi.mock("@/lib/queryClient", () => ({
  apiRequest: (...args: unknown[]) => apiRequestMock(...args),
  getApiErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/components/layout/PageHeader", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("@/lib/component-contributions", () => ({
  ComponentSlot: () => null,
}));
vi.mock("wouter", () => ({
  Link: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a>,
  useParams: () => ({ id: currentItemId }),
}));

import WorkerIdentityReviewPage from "../client/src/pages/worker-identity-review";
import WorkerIdentityReviewItemPage from "../client/src/pages/worker-identity-review-item";
import {
  buildIdentityReviewQueueSearch,
  parseIdentityReviewQueueParams,
  type IdentityReviewDetail,
  type IdentityReviewListItem,
  type IdentityReviewListResponse,
  type IdentityReviewNeighbors,
} from "../shared/worker-identity-review";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

beforeEach(() => {
  apiRequestMock.mockReset();
  currentItemId = "rev-2";
  window.history.replaceState(null, "", "/workers/identity-review");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  client.clear();
});

function makeItem(overrides: Partial<IdentityReviewListItem> = {}): IdentityReviewListItem {
  return {
    id: "rev-1",
    scenario: "A",
    scenarioLabel: "Scenario A: apparent SSN keying error",
    reason: "Which SSN is right?",
    status: "open",
    resolvedAt: null,
    resolvedByEmail: null,
    decision: null,
    decisionLabel: null,
    employerId: "emp-1",
    employerName: "Acme Builders",
    wizardId: "wiz-1",
    rowIndex: 0,
    uploadMonth: "2026-11",
    uploaded: { name: "Michael Alvarez", given: "Michael", family: "Alvarez", ssnLast4: "1113", dateOfBirth: "1985-03-02" },
    worker: { id: "w-1", name: "Michael Alvarez", siriusId: "41820", ssnLast4: "1112", birthDate: "1985-03-02" },
    employerWaiting: false,
    employerAcknowledgment: null,
    documentAttached: null,
    documentFileId: null,
    createdAt: "2026-12-10T12:00:00.000Z",
    daysOpen: 8,
    ...overrides,
  };
}

function makeDetail(overrides: Partial<IdentityReviewDetail> = {}): IdentityReviewDetail {
  return {
    ...makeItem(),
    note: null,
    employerEarlierUploadCount: null,
    heldRow: false,
    upload: { wizardId: "wiz-1", type: "bao_monthly_hours", status: "completed", href: "/wizards/wiz-1" },
    reportedSsns: [{ id: "id-row-1", last4: "1113", matchesUpload: true }],
    candidates: [],
    actions: {
      confirm: true,
      confirmSsn: true,
      moveHours: false,
      merge: false,
      recordMerge: false,
      notSamePerson: false,
      resolveUpload: false,
      resolveCreateNew: false,
    },
    canAct: true,
    ...overrides,
  };
}

describe("Identity Review queue query param helpers", () => {
  it("parses defaults and omits default params when serializing", () => {
    const parsed = parseIdentityReviewQueueParams("");
    expect(parsed).toEqual({
      status: "open",
      filter: "all",
      search: "",
      sort: "urgent",
      workerId: null,
    });
    expect(buildIdentityReviewQueueSearch(parsed)).toBe("");
  });

  it("round-trips non-default queue criteria and ignores sort for non-open statuses", () => {
    const openQs = buildIdentityReviewQueueSearch({
      status: "open",
      filter: "ssn",
      search: "Acme",
      sort: "oldest",
      workerId: "w-9",
    });
    expect(openQs).toBe("?filter=ssn&search=Acme&sort=oldest&workerId=w-9");
    expect(parseIdentityReviewQueueParams(openQs)).toEqual({
      status: "open",
      filter: "ssn",
      search: "Acme",
      sort: "oldest",
      workerId: "w-9",
    });

    const closedQs = buildIdentityReviewQueueSearch({
      status: "closed",
      filter: "duplicate",
      search: "2026-11",
      sort: "oldest",
      workerId: null,
    });
    expect(closedQs).toBe("?status=closed&filter=duplicate&search=2026-11");
  });
});

describe("Worker Identity Review queue context & Previous/Next navigation", () => {
  it("restores queue context from URL on list page and forwards it to item links", async () => {
    window.history.replaceState(null, "", "/workers/identity-review?filter=ssn&search=Acme&sort=oldest");
    const listResp: IdentityReviewListResponse = {
      items: [makeItem({ id: "rev-42" })],
      total: 1,
      waiting: 0,
      filterCounts: { all: 5, waiting: 1, employer_says_wrong: 0, ssn: 1, duplicate: 2, name: 2 },
      page: 1,
      pageSize: 50,
      status: "open",
      canAct: true,
    };
    apiRequestMock.mockResolvedValue(listResp);

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    expect(apiRequestMock).toHaveBeenCalledWith(
      "GET",
      "/api/worker-identity-review/items?status=open&page=1&pageSize=50&filter=ssn&sort=oldest&search=Acme",
    );
    const openLink = container.querySelector('[data-testid="button-open-rev-42"]') as HTMLAnchorElement;
    expect(openLink?.getAttribute("href")).toBe("/workers/identity-review/rev-42?filter=ssn&search=Acme&sort=oldest");
  });

  it("renders position, Previous, Next, and Back links preserving queue context, and disables boundary buttons", async () => {
    window.history.replaceState(null, "", "/workers/identity-review/rev-2?filter=ssn&search=Acme&sort=oldest");
    currentItemId = "rev-2";
    const navResp: IdentityReviewNeighbors = { prevId: "rev-1", nextId: "rev-3", position: 2, total: 12 };

    apiRequestMock.mockImplementation((_method: string, url: string) => {
      if (url.includes("/neighbors")) return Promise.resolve(navResp);
      return Promise.resolve(makeDetail({ id: currentItemId }));
    });

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewItemPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    expect(apiRequestMock).toHaveBeenCalledWith(
      "GET",
      "/api/worker-identity-review/items/rev-2/neighbors?filter=ssn&search=Acme&sort=oldest",
    );
    expect(container.querySelector('[data-testid="text-queue-position"]')?.textContent).toBe("2 of 12");
    expect(container.querySelector('[data-testid="button-review-prev"]')?.getAttribute("href")).toBe(
      "/workers/identity-review/rev-1?filter=ssn&search=Acme&sort=oldest",
    );
    expect(container.querySelector('[data-testid="button-review-next"]')?.getAttribute("href")).toBe(
      "/workers/identity-review/rev-3?filter=ssn&search=Acme&sort=oldest",
    );
    expect(container.querySelector('[data-testid="link-back-to-list"]')?.getAttribute("href")).toBe(
      "/workers/identity-review?filter=ssn&search=Acme&sort=oldest",
    );

    // Direct load at first item (no query params) uses default open queue order and disables Previous.
    window.history.replaceState(null, "", "/workers/identity-review/rev-1");
    currentItemId = "rev-1";
    apiRequestMock.mockImplementation((_method: string, url: string) => {
      if (url.includes("/neighbors")) {
        return Promise.resolve({ prevId: null, nextId: "rev-2", position: 1, total: 3 } satisfies IdentityReviewNeighbors);
      }
      return Promise.resolve(makeDetail({ id: "rev-1" }));
    });

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewItemPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    expect(apiRequestMock).toHaveBeenCalledWith("GET", "/api/worker-identity-review/items/rev-1/neighbors");
    expect(container.querySelector('[data-testid="text-queue-position"]')?.textContent).toBe("1 of 3");
    const prevBtn = container.querySelector('[data-testid="button-review-prev"]') as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(container.querySelector('[data-testid="button-review-next"]')?.getAttribute("href")).toBe(
      "/workers/identity-review/rev-2",
    );
  });

  it("keeps Previous and Next usable after resolving an open item when it leaves the open queue", async () => {
    window.history.replaceState(null, "", "/workers/identity-review/rev-2");
    currentItemId = "rev-2";
    let resolved = false;

    apiRequestMock.mockImplementation((method: string, url: string) => {
      if (method === "POST" && url.endsWith("/confirm-ssn")) {
        resolved = true;
        return Promise.resolve({ success: true });
      }
      if (url.includes("/neighbors")) {
        return Promise.resolve(
          resolved
            ? ({ prevId: null, nextId: null, position: null, total: 2 } satisfies IdentityReviewNeighbors)
            : ({ prevId: "rev-1", nextId: "rev-3", position: 2, total: 3 } satisfies IdentityReviewNeighbors),
        );
      }
      return Promise.resolve(
        makeDetail({
          id: "rev-2",
          status: resolved ? "confirmed" : "open",
          decision: resolved ? "ssn_keep_actual" : null,
          resolvedAt: resolved ? "2026-12-18T12:00:00.000Z" : null,
          resolvedByEmail: resolved ? "staff@fund.org" : null,
        }),
      );
    });

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewItemPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    expect(container.querySelector('[data-testid="button-review-next"]')?.getAttribute("href")).toBe(
      "/workers/identity-review/rev-3",
    );

    const confirmBtn = container.querySelector('[data-testid="button-confirm-ssn"]') as HTMLButtonElement;
    await act(async () => {
      confirmBtn.click();
    });
    await flush();
    await flush();

    // Item is now closed, neighbors refetched with position: null, yet Previous/Next remain usable.
    expect(container.querySelector('[data-testid="text-resolution"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="button-review-prev"]')?.getAttribute("href")).toBe(
      "/workers/identity-review/rev-1",
    );
    expect(container.querySelector('[data-testid="button-review-next"]')?.getAttribute("href")).toBe(
      "/workers/identity-review/rev-3",
    );
  });

  it("resets unsaved form inputs, selections, expanded sections, and dialogs when navigating to another item", async () => {
    window.history.replaceState(null, "", "/workers/identity-review/rev-2");
    currentItemId = "rev-2";

    apiRequestMock.mockImplementation((_method: string, url: string) => {
      if (url.includes("/neighbors")) {
        return Promise.resolve({ prevId: "rev-1", nextId: "rev-3", position: 2, total: 3 } satisfies IdentityReviewNeighbors);
      }
      return Promise.resolve(makeDetail({ id: currentItemId }));
    });

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewItemPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    // Enter a note, switch SSN choice, expand other actions, and open the Confirm dialog.
    const noteEl = container.querySelector('[data-testid="input-ssn-note"]') as HTMLTextAreaElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!;
      setter.call(noteEl, "Draft verification note");
      noteEl.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const useReported = container.querySelector('[data-testid="radio-use-reported"]') as HTMLInputElement;
    await act(async () => {
      useReported.click();
    });
    const toggleOther = container.querySelector('[data-testid="toggle-other-case-actions"]') as HTMLButtonElement;
    await act(async () => {
      toggleOther.click();
    });
    const confirmOpenBtn = container.querySelector('[data-testid="button-confirm"]') as HTMLButtonElement;
    expect(confirmOpenBtn).toBeTruthy();
    await act(async () => {
      confirmOpenBtn.click();
    });
    expect(document.querySelector('[data-testid="input-action-note"]')).toBeTruthy();

    // Navigate to rev-3.
    window.history.replaceState(null, "", "/workers/identity-review/rev-3");
    currentItemId = "rev-3";
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewItemPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    const nextNoteEl = container.querySelector('[data-testid="input-ssn-note"]') as HTMLTextAreaElement;
    expect(nextNoteEl.value).toBe("");
    const nextKeepActual = container.querySelector('[data-testid="radio-keep-actual"]') as HTMLInputElement;
    expect(nextKeepActual.checked).toBe(true);
    // Secondary actions collapsed again and confirmation dialog closed.
    expect(container.querySelector('[data-testid="button-confirm"]')).toBeNull();
    expect(document.querySelector('[data-testid="input-action-note"]')).toBeNull();
  });
});
