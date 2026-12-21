// @vitest-environment jsdom
import React, { act } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/queryClient", () => ({
  queryClient: { invalidateQueries: vi.fn() },
  apiRequest: vi.fn(),
}));
vi.mock("wouter", () => ({
  Link: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a>,
}));

import { MaskModeProvider } from "@/privacy/MaskMode";
import { transformPersonalDisplays } from "../../../../scripts/build/personal-displays";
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

async function renderStep(stepData: Record<string, unknown>, maskMode?: "on" | "off") {
  const dataKey = ["/api/wizards", "wiz-1", "dispatch", "verify", "data"];
  client.setQueryData(dataKey, stepData);
  const content = (
    <QueryClientProvider client={client}>
      <VerifyNewWorkers
        wizardId="wiz-1"
        wizardType="bao_monthly_hours"
        step={{ id: "verify", name: "Verify Workers", kind: "run", state: "in_progress" }}
      />
    </QueryClientProvider>
  );
  if (maskMode) {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ enabled: true, mode: maskMode, revision: 1, canToggle: true }),
    } as Response);
  }
  await act(async () => {
    root.render(maskMode ? <MaskModeProvider>{content}</MaskModeProvider> : content);
  });
  if (maskMode) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: 0 } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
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

  it("renders the unified employer UI with no staff action panel or settings link", async () => {
    await renderStep(makeStepData({
      fundContact: { phone: null, email: null },
      rows: [makeRow({ rowIndex: 0, options: ["fix_file"] })],
    }));

    expect(container.querySelector('[data-testid="staff-actions-0"]')).toBeNull();
    expect(container.querySelector('[data-testid="link-duplicate-worker-uploads-settings"]')).toBeNull();
    expect(container.querySelector('[data-testid="badge-mode"]')?.textContent).toBe("Stop and resolve");
    expect(container.querySelector('[data-testid="employer-progress-bar"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="fund-contact-0"]')?.textContent).toBe(
      "Contact the fund and mention Row 1 of this upload.",
    );
  });
});

describe("VerifyNewWorkers Mask Mode", () => {
  function makeRichEmployerStepData() {
    return makeStepData({
      viewer: "employer",
      rows: [
        makeRow({
          rowIndex: 0,
          rowReference: "Row 1",
          ssnMasked: "***-**-1113",
          firstName: "Michael",
          lastName: "Alvarez",
          dateOfBirth: "1985-03-02",
          options: ["fix_file", "acknowledge_a", "ssn_changed", "create_new_b", "create_new_possible_dup"],
          target: { workerId: "w-1", name: "Michael Alvarez", ssnLast4: "1112" },
          earlierUploads: [{ wizardId: "wiz-prev", year: 2026, month: 10, monthLabel: "Oct 2026", href: "/wizards/wiz-prev" }],
          reasons: ["Same name, same date of birth, SSN differs by one digit"],
          reasonParts: [[{ text: "Same name, same date of birth, SSN differs by one digit" }]],
          impact: {
            ...makeRow().impact,
            workerRecord: [
              "Posts to Michael Alvarez",
              'Saves "Mike Alvarez" as another name the worker is known by',
              "Adds Reported SSN ending 1113 as an alternate ID",
            ],
            workerRecordParts: [
              [{ text: "Posts to " }, { text: "Michael Alvarez", kind: "name" }],
              [{ text: 'Saves "' }, { text: "Mike Alvarez", kind: "name" }, { text: '" as another name the worker is known by' }],
              [{ text: "Adds Reported SSN ending " }, { text: "1113", kind: "ssn" }, { text: " as an alternate ID" }],
            ],
            hours: "143.5 hours for Nov 2026 go to Michael Alvarez",
            hoursParts: [{ text: "143.5 hours for Nov 2026 go to " }, { text: "Michael Alvarez", kind: "name" }],
            benefits: "Counts toward Michael Alvarez's eligibility for Dec 2026",
            benefitsParts: [
              { text: "Counts toward " },
              { text: "Michael Alvarez", kind: "name" },
              { text: "'s eligibility for Dec 2026" },
            ],
          },
        }),
        // Row with missing name + missing target name to verify fallbacks remain unmasked.
        makeRow({
          rowIndex: 1,
          rowReference: "Row 2",
          ssnMasked: "***-**-9876",
          firstName: null,
          lastName: null,
          dateOfBirth: null,
          options: ["fix_file", "acknowledge_a"],
          target: null,
        }),
        // Automatic match row.
        makeRow({
          rowIndex: 2,
          rowReference: "Row 3",
          flagged: false,
          stopped: false,
          ssnMasked: "***-**-4455",
          firstName: "Elena",
          lastName: "Torres",
          impact: {
            ...makeRow().impact,
            workerRecord: ["Posts to Elena Torres", "Adds Reported SSN ending 4455 as an alternate ID"],
            workerRecordParts: [
              [{ text: "Posts to " }, { text: "Elena Torres", kind: "name" }],
              [{ text: "Adds Reported SSN ending " }, { text: "4455", kind: "ssn" }, { text: " as an alternate ID" }],
            ],
          },
        }),
      ],
    });
  }

  it("masks all personal displays in employer view with Mask Mode ON while keeping fund contact, fallbacks, and prose intact, and restores them when OFF", async () => {
    const data = makeRichEmployerStepData();
    await renderStep(data, "on");

    // Expand other options on rows 0 and 1.
    for (const idx of [0, 1]) {
      const toggle = container.querySelector(`[data-testid="toggle-other-options-${idx}"]`) as HTMLButtonElement;
      await act(async () => { toggle.click(); });
    }

    // Flagged row 0 header & description.
    expect(container.querySelector('[data-testid="text-row-title-0"]')?.textContent).toBe("Row 1: M****** A******");
    expect(container.querySelector('[data-testid="text-row-description-0"]')?.textContent).toBe("SSN ***-**-**** · born 1***-**-**");

    // Structured impact fields mask personal segments without garbling prose.
    expect(container.querySelector('[data-testid="impact-record-0"]')?.textContent).toBe(
      'Posts to M****** A******. Saves "M*** A******" as another name the worker is known by. Adds Reported SSN ending 1*** as an alternate ID.',
    );
    expect(container.querySelector('[data-testid="impact-hours-0"]')?.textContent).toBe(
      "143.5 hours for Nov 2026 go to M****** A******",
    );
    expect(container.querySelector('[data-testid="impact-benefits-0"]')?.textContent).toBe(
      "Counts toward M****** A******'s eligibility for Dec 2026",
    );

    // Employer options mask target name, target SSN last-4, and uploaded SSN.
    const ackText = container.querySelector('[data-testid="option-acknowledge-a-0"]')?.textContent ?? "";
    expect(ackText).toContain("The SSN on file for M****** A******, SSN ending 1*** is wrong. Use the SSN in this file (ending 1***) for this worker from now on.");
    expect(ackText).toContain("saves the uploaded SSN (***-**-****) as Reported SSN (unconfirmed)");
    expect(ackText).toContain("Earlier uploads from your organization reporting M****** A****** (SSN ending 1***):");
    expect(ackText).toContain("The SSN on file is wrong — use ending 1*** for M****** A******");
    expect(ackText).not.toContain("Michael Alvarez");
    expect(ackText).not.toContain("1112");
    expect(ackText).not.toContain("1113");

    const ssnChangedText = container.querySelector('[data-testid="option-ssn-changed-0"]')?.textContent ?? "";
    expect(ssnChangedText).toContain("Posts these hours to M****** A******, saves the uploaded SSN (***-**-****)");
    const createNewBText = container.querySelector('[data-testid="option-create-new-b-0"]')?.textContent ?? "";
    expect(createNewBText).toContain("uploaded SSN (***-**-****) and records that they are not a duplicate of M****** A******");
    const createNewDupText = container.querySelector('[data-testid="option-create-new-possible-dup-0"]')?.textContent ?? "";
    expect(createNewDupText).toContain("uploaded SSN (***-**-****)");

    // Fallback placeholders remain unmasked.
    expect(container.querySelector('[data-testid="text-row-title-1"]')?.textContent).toBe("Row 2: (no name)");
    expect(container.querySelector('[data-testid="option-acknowledge-a-1"]')?.textContent).toContain(
      "The SSN on file for this worker is wrong. Use the SSN in this file (ending 9***) for this worker from now on.",
    );

    // Automatic match row masks uploaded name, SSN, and workerRecord parts.
    expect(container.querySelector('[data-testid="row-automatic-2"]')?.textContent).toBe(
      "Row 3: E**** T***** (***-**-****) — Posts to E**** T*****; Adds Reported SSN ending 4*** as an alternate ID",
    );

    // Non-personal fund contact info & totals remain unmasked.
    expect(container.querySelector('[data-testid="fund-contact-0"]')?.textContent).toBe(
      "Questions? Contact the fund at 555-0100 / fund@example.org and mention Row 1 of this upload.",
    );
    expect(container.querySelector('[data-testid="text-summary-hours"]')?.textContent).toBe("143.5 hours affected");
    expect(container.querySelector('[data-testid="text-summary-dollars"]')?.textContent).toBe("$286.99 billed on these rows");

    // Turning Mask Mode OFF restores all original values.
    await act(async () => root.unmount());
    root = createRoot(container);
    await renderStep(data, "off");
    const toggle0 = container.querySelector('[data-testid="toggle-other-options-0"]') as HTMLButtonElement;
    await act(async () => { toggle0.click(); });

    expect(container.querySelector('[data-testid="text-row-title-0"]')?.textContent).toBe("Row 1: Michael Alvarez");
    expect(container.querySelector('[data-testid="text-row-description-0"]')?.textContent).toBe("SSN ***-**-1113 · born 1985-03-02");
    expect(container.querySelector('[data-testid="impact-hours-0"]')?.textContent).toBe("143.5 hours for Nov 2026 go to Michael Alvarez");
    expect(container.querySelector('[data-testid="option-acknowledge-a-0"]')?.textContent).toContain("Michael Alvarez, SSN ending 1112");
    expect(container.querySelector('[data-testid="row-automatic-2"]')?.textContent).toContain("Elena Torres (***-**-4455)");
  });

  it("produces no implicit Vite personal-display rewrites or double-masking on VerifyNewWorkers.tsx", () => {
    const file = path.resolve(
      process.cwd(),
      "components/sitespecific.bao/client/src/components/wizards/framework/VerifyNewWorkers.tsx",
    );
    const code = readFileSync(file, "utf8");
    const result = transformPersonalDisplays(code, file);
    expect(result.sites).toEqual([]);
    expect(result.code).not.toContain("<SiriusPersonalValue");
    expect(result.code).not.toContain("<SiriusPersonalSurface");
  });
});
