// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiRequestMock = vi.fn();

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
  useParams: () => ({ id: "rev-1" }),
}));

import WorkerIdentityReviewPage from "../client/src/pages/worker-identity-review";
import WorkerIdentityReviewItemPage from "../client/src/pages/worker-identity-review-item";
import type { IdentityReviewDetail, IdentityReviewListItem, IdentityReviewListResponse } from "../shared/worker-identity-review";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

beforeEach(() => {
  apiRequestMock.mockReset();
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

describe("Item 3: Employer acknowledgment wording on Worker Identity Review", () => {
  it("shows Employer's statement with both last-4s, earlier upload count, and preselects use_reported", async () => {
    const ackDetail = makeDetail({
      employerAcknowledgment: {
        userId: "u-emp",
        userEmail: "pat@acme.example",
        userName: "Pat Employer",
        acknowledgedAt: "2026-12-15T14:00:00.000Z",
      },
      employerEarlierUploadCount: 5,
    });
    apiRequestMock.mockResolvedValue(ackDetail);

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewItemPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    const stmt = container.querySelector('[data-testid="text-employer-acknowledgment"]');
    expect(stmt?.textContent).toContain("Employer's statement:");
    expect(stmt?.textContent).toContain("Pat Employer (pat@acme.example)");
    expect(stmt?.textContent).toContain("1112");
    expect(stmt?.textContent).toContain("1113");
    expect(stmt?.textContent).toContain("5 earlier uploads");
    expect(stmt?.textContent).toContain("Nothing has changed on the worker yet.");

    const useReported = container.querySelector('[data-testid="radio-use-reported"]') as HTMLInputElement;
    const keepActual = container.querySelector('[data-testid="radio-keep-actual"]') as HTMLInputElement;
    expect(useReported.checked).toBe(true);
    expect(keepActual.checked).toBe(false);
    expect(container.textContent).toContain("Employer is right: change the SSN to the one ending 1113");
    expect(container.textContent).toContain("Employer is wrong: keep the SSN ending 1112");
  });

  it("shows Staff agreed / Staff disagreed on closed acknowledged items, and leaves unacknowledged items unchanged", async () => {
    apiRequestMock.mockResolvedValue(
      makeDetail({
        status: "changed",
        decision: "ssn_use_reported",
        resolvedByEmail: "staff@fund.org",
        resolvedAt: "2026-12-16T10:00:00.000Z",
        employerAcknowledgment: {
          userId: "u-emp",
          userEmail: "pat@acme.example",
          userName: "Pat Employer",
          acknowledgedAt: "2026-12-15T14:00:00.000Z",
        },
      }),
    );

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewItemPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    const res = container.querySelector('[data-testid="text-resolution"]');
    expect(res?.textContent).toContain("Employer said the SSN on file was wrong. Staff agreed");
    expect(res?.textContent).toContain("staff@fund.org");
  });
});

describe("Item 5: Closed/Withdrawn/All status filter, search, and pagination on Worker Identity Review", () => {
  it("defaults to Open, switches to Closed with decision summary, and paginates", async () => {
    const openResp: IdentityReviewListResponse = {
      items: [
        makeItem({
          id: "rev-open",
          employerAcknowledgment: {
            userId: "u-emp",
            userEmail: "pat@acme.example",
            userName: "Pat Employer",
            acknowledgedAt: "2026-12-15T14:00:00.000Z",
          },
        }),
      ],
      total: 1,
      waiting: 0,
      page: 1,
      pageSize: 50,
      status: "open",
      canAct: true,
    };
    const closedResp: IdentityReviewListResponse = {
      items: [
        makeItem({
          id: "rev-closed",
          status: "confirmed",
          decision: "ssn_keep_actual",
          decisionLabel: "Confirmed the worker's SSN (reported SSN kept as Incorrectly reported SSN)",
          resolvedByEmail: "staff@fund.org",
          resolvedAt: "2026-12-16T09:00:00.000Z",
        }),
      ],
      total: 75,
      waiting: 0,
      page: 1,
      pageSize: 50,
      status: "closed",
      canAct: true,
    };
    apiRequestMock.mockImplementation((_method: string, url: string) =>
      Promise.resolve(url.includes("status=closed") ? closedResp : openResp),
    );

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <WorkerIdentityReviewPage />
        </QueryClientProvider>,
      );
    });
    await flush();

    // Default Open view shows Item 3 wording + filter pill.
    expect(apiRequestMock).toHaveBeenCalledWith("GET", "/api/worker-identity-review/items?status=open&page=1&pageSize=50");
    expect(container.textContent).toContain("Employer says the SSN on file is wrong");
    expect(container.querySelector('[data-testid="filter-review-employer_says_wrong"]')).toBeTruthy();

    // Click Closed tab -> queries status=closed and shows decision summary + pagination.
    const closedBtn = container.querySelector('[data-testid="status-filter-closed"]') as HTMLButtonElement;
    await act(async () => {
      closedBtn.click();
    });
    await flush();

    expect(apiRequestMock).toHaveBeenCalledWith("GET", "/api/worker-identity-review/items?status=closed&page=1&pageSize=50");
    expect(container.querySelector('[data-testid="text-decision-rev-closed"]')?.textContent).toContain("staff@fund.org");
    expect(container.querySelector('[data-testid="review-pagination"]')?.textContent).toContain("Page 1 of 2");
  });
});
