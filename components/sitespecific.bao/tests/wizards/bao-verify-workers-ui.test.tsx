// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ hasPermission: () => false }),
}));
vi.mock("@/lib/queryClient", () => ({
  queryClient: { invalidateQueries: vi.fn() },
  apiRequest: vi.fn(),
}));
vi.mock("wouter", () => ({
  Link: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a>,
}));

import { VerifyNewWorkers, formatFundContactLine } from "../../client/src/components/wizards/framework/VerifyNewWorkers";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    rowIndex: 0,
    rowReference: "Row 1",
    ssnMasked: "***-**-1113",
    firstName: "Michael",
    lastName: "Alvarez",
    dateOfBirth: "1985-03-02",
    scenario: "A",
    scenarioLabel: "Scenario A: apparent SSN keying error",
    flagged: true,
    level: "strong",
    reasons: ["Same name, same date of birth, SSN differs by one digit"],
    impact: {
      scenario: "Scenario A: apparent SSN keying error",
      workerRecord: ["Posts to an existing worker"],
      hours: "143.5 hours for Nov 2026 go to an existing worker",
      benefits: "Counts toward eligibility",
      employerBalance: "$286.99 billed now.",
      followUp: "Fund review item open: Employer is waiting.",
      stop: {
        reason: "A strong match stops this upload.",
        resolve: "Fix the file and upload it again.",
      },
      hoursValue: 143.5,
      billedValue: "286.99",
      workerDependent: false,
    },
    employerNote: null,
    minimalEmployerPanel: false,
    hardReject: false,
    earlierUploads: [],
    target: null,
    workers: [],
    stopped: true,
    options: ["fix_file"],
    canUploadDocument: false,
    decision: null,
    ...overrides,
  };
}

function makeStepData(overrides: Record<string, unknown> = {}) {
  return {
    viewer: "employer",
    mode: "stop_and_resolve",
    processBlocker: null,
    fundContact: { phone: "555-0100", email: "fund@example.org" },
    scan: { mode: "stop_and_resolve", checkedRows: 5, completedAt: "2026-12-17T00:00:00.000Z", workMonth: "Nov 2026" },
    summary: {
      flaggedRows: 1,
      byScenario: { A: 1 },
      hours: 143.5,
      dollars: "286.99",
      workerDependentRows: 0,
      blockingRows: 1,
    },
    rows: [makeRow()],
    ...overrides,
  };
}

async function renderStep(stepData: Record<string, unknown>) {
  const dataKey = ["/api/wizards", "wiz-1", "dispatch", "verify", "data"];
  client.setQueryData(dataKey, stepData);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <VerifyNewWorkers
          wizardId="wiz-1"
          wizardType="bao_monthly_hours"
          step={{ id: "verify", name: "Verify Workers", kind: "run", state: "in_progress" }}
        />
      </QueryClientProvider>,
    );
  });
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: 0 } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  container.remove();
});

describe("formatFundContactLine", () => {
  it("formats both, phone-only, email-only, and neither contact details", () => {
    expect(formatFundContactLine({ phone: "555-0100", email: "fund@example.org" }, "Row 3")).toBe(
      "Questions? Contact the fund at 555-0100 / fund@example.org and mention Row 3 of this upload.",
    );
    expect(formatFundContactLine({ phone: "555-0100", email: null }, "Row 3")).toBe(
      "Questions? Contact the fund at 555-0100 and mention Row 3 of this upload.",
    );
    expect(formatFundContactLine({ phone: "", email: "fund@example.org" }, "Row 3")).toBe(
      "Questions? Contact the fund at fund@example.org and mention Row 3 of this upload.",
    );
    expect(formatFundContactLine({ phone: null, email: null }, "Row 3")).toBe(
      "Contact the fund and mention Row 3 of this upload.",
    );
  });
});

describe("VerifyNewWorkers employer row UI", () => {
  it("renders a single always-visible contact line and omits the expander for fix-file-only rows", async () => {
    await renderStep(makeStepData({
      rows: [
        makeRow({ rowIndex: 0, rowReference: "Row 1", options: ["fix_file"] }),
        makeRow({
          rowIndex: 1,
          rowReference: "Row 2",
          stopped: false,
          options: [],
          impact: { ...makeRow().impact, stop: null },
          employerNote: "We matched this row to an existing worker. The fund may follow up.",
        }),
      ],
    }));

    // Fix-file-only stopped row: no expander, no option list, one contact line.
    expect(container.querySelector('[data-testid="toggle-other-options-0"]')).toBeNull();
    expect(container.querySelector('[data-testid="other-options-panel-0"]')).toBeNull();
    expect(container.querySelector('[data-testid="option-contact-fund-0"]')).toBeNull();
    const contact0 = container.querySelector('[data-testid="fund-contact-0"]');
    expect(contact0?.textContent).toBe(
      "Questions? Contact the fund at 555-0100 / fund@example.org and mention Row 1 of this upload.",
    );
    const card0Text = container.querySelector('[data-testid="card-verify-row-0"]')?.textContent ?? "";
    expect(card0Text.match(/Contact the fund/g)?.length).toBe(1);

    // Non-stopped flagged row also shows one contact line.
    const contact1 = container.querySelector('[data-testid="fund-contact-1"]');
    expect(contact1?.textContent).toBe(
      "Questions? Contact the fund at 555-0100 / fund@example.org and mention Row 2 of this upload.",
    );
    const card1Text = container.querySelector('[data-testid="card-verify-row-1"]')?.textContent ?? "";
    expect(card1Text.match(/Contact the fund/g)?.length).toBe(1);
  });

  it("renders the expander only when the row has real alternatives and never shows a contact_fund option inside it", async () => {
    await renderStep(makeStepData({
      rows: [
        makeRow({
          rowIndex: 0,
          rowReference: "Row 1",
          options: ["fix_file", "acknowledge_a"],
          target: { workerId: "w-1", name: "Michael Alvarez", ssnLast4: "1112" },
        }),
      ],
    }));

    const toggle = container.querySelector('[data-testid="toggle-other-options-0"]') as HTMLButtonElement | null;
    expect(toggle).not.toBeNull();
    expect(toggle?.textContent).toContain("See other ways to resolve this");

    await act(async () => {
      toggle!.click();
    });

    expect(container.querySelector('[data-testid="option-acknowledge-a-0"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="option-contact-fund-0"]')).toBeNull();
    const card0Text = container.querySelector('[data-testid="card-verify-row-0"]')?.textContent ?? "";
    expect(card0Text.match(/Contact the fund/g)?.length).toBe(1);
  });

  it("does not render the employer contact line in staff view", async () => {
    await renderStep(makeStepData({
      viewer: "staff",
      rows: [makeRow({ rowIndex: 0, options: ["attach", "create", "ssn_changed"] })],
    }));

    expect(container.querySelector('[data-testid="fund-contact-0"]')).toBeNull();
    expect(container.querySelector('[data-testid="staff-actions-0"]')).not.toBeNull();
  });
});
