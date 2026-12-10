import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BaoCoverageSummary } from "../../client/src/plugins/dashboard/bao-worker-coverage/BaoWorkerCoverage";
import { BaoWorkerCoverage, BaoWorkerCoverageView } from "../../client/src/plugins/dashboard/bao-worker-coverage/BaoWorkerCoverage";
import WorkerBenefitsSummary from "../../client/src/pages/worker-benefits-summary";

const dashboardContent = vi.hoisted(() => ({
  result: { data: null as BaoCoverageSummary | null, isLoading: false, isError: false },
  calls: [] as unknown[][],
  isStaff: false,
}));

vi.mock("../../../../client/src/plugins/dashboard/useDashboardContent", () => ({
  useDashboardContent: (...args: unknown[]) => {
    dashboardContent.calls.push(args);
    return dashboardContent.result;
  },
}));

vi.mock("../../../../client/src/components/layouts/WorkerLayout", () => ({
  WorkerLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  useWorkerLayout: () => ({ worker: { id: "staff-worker-456" } }),
}));

vi.mock("../../../../client/src/contexts/AuthContext", () => ({
  useAuth: () => ({ hasPermission: (permission: string) => permission === "staff" && dashboardContent.isStaff }),
}));

vi.mock("../../client/src/pages/worker-monthly-coverage-history", () => ({
  WorkerMonthlyCoverageHistory: () => <div data-testid="worker-monthly-coverage-history" />,
}));

const summary = (overrides: Partial<BaoCoverageSummary> = {}): BaoCoverageSummary => ({
  workerId: "worker/123",
  state: "available",
  current: {
    coverageMonth: { year: 2027, month: 2, label: "February 2027" },
    workMonth: { year: 2026, month: 11, label: "November 2026" },
    hours: { reported: 100, required: 100, thresholdMet: true },
    coverage: "covered",
    causes: { hours: null, balance: null },
  },
  balance: {
    available: true,
    totals: [{ currency: "USD", amount: "0.00", formatted: "$0.00" }],
  },
  future: [
    {
      workMonth: { year: 2026, month: 12, label: "December 2026" },
      coverageMonth: { year: 2027, month: 3, label: "March 2027" },
      hours: { reported: 100, required: 100, thresholdMet: true },
      status: "met",
      deadline: "2027-01-20",
    },
    {
      workMonth: { year: 2027, month: 1, label: "January 2027" },
      coverageMonth: { year: 2027, month: 4, label: "April 2027" },
      hours: { reported: 49.5, required: 100, thresholdMet: false },
      status: "pending",
      deadline: "2027-02-20",
    },
  ],
  ...overrides,
});

function renderWidget(data: BaoCoverageSummary) {
  dashboardContent.result = { data, isLoading: false, isError: false };
  return renderToStaticMarkup(
    <Router hook={() => ["/", () => {}]}>
      <BaoWorkerCoverage userId="signed-in-viewer" userRoles={[]} />
    </Router>,
  );
}

describe("BAO worker coverage dashboard widget", () => {
  it("removes the entire never-used balance block in both entry points and expands hours", () => {
    const base = summary();
    const data = summary({ balance: { ...base.balance, visibility: "hidden" } });
    const member = renderWidget(data);
    dashboardContent.result = { data, isLoading: false, isError: false };
    const staff = renderToStaticMarkup(<Router hook={() => ["/", () => {}]}><WorkerBenefitsSummary /></Router>);
    for (const html of [member, staff]) {
      expect(html).not.toContain("Account balance");
      expect(html).not.toContain("Pay Balance");
      expect(html).not.toContain("/ledger/pay");
      expect(html).toContain("coverage-first-details--hours-only");
      expect(html).toContain("Work hours");
      expect(html).toContain("February 2027");
      expect(html).toContain("Looking ahead");
    }
  });

  it.each(["shown", "unknown", undefined] as const)("keeps paid-off or unknown balances visible (%s)", (visibility) => {
    const base = summary();
    const html = renderWidget(summary({ balance: { ...base.balance, visibility } }));
    expect(html).toContain("Account balance");
    expect(html).toContain("Pay Balance");
    expect(html).toContain("$0.00");
    expect(html).not.toContain("coverage-first-details--hours-only");
  });

  it("does not hide current nonzero, unavailable or blocking balance evidence", () => {
    const base = summary();
    for (const balance of [
      { available: false, totals: [] },
      { available: true, totals: [{ currency: "EUR", amount: "-1.00", formatted: "-€1.00" }] },
    ]) {
      expect(renderWidget(summary({ balance: { ...balance, visibility: "hidden" } }))).toContain("Pay Balance");
    }
    expect(renderWidget(summary({
      balance: { ...base.balance, visibility: "hidden" },
      current: { ...base.current, coverage: "not-covered", causes: { hours: null, balance: true } },
    }))).toContain('data-blocking="balance"');
  });

  beforeEach(() => {
    dashboardContent.result = { data: null, isLoading: false, isError: false };
    dashboardContent.calls = [];
    dashboardContent.isStaff = false;
  });

  it("links the member's balance to the card worker, not the signed-in user", () => {
    const html = renderWidget(summary());
    expect(html).toContain('href="/workers/worker%2F123/ledger/pay"');
    expect(html).toMatch(/<a\b[^>]*href="\/workers\/worker%2F123\/ledger\/pay"[^>]*>Pay Balance<\/a>/);
    expect(html).toMatch(/class="coverage-first-balance-row"[\s\S]*Account balance[\s\S]*\$0\.00[\s\S]*Pay Balance/);
    expect(html).not.toContain("/workers/signed-in-viewer/ledger/pay");
    expect(html).toContain('href="/workers/worker%2F123/benefits/summary#monthly-coverage-history"');
  });

  it("shows the balance action for zero, positive, credit and unavailable totals, including a blocking balance", () => {
    const base = summary();
    const balances: BaoCoverageSummary["balance"][] = [
      base.balance,
      { available: true, totals: [{ currency: "USD", amount: "12.50", formatted: "$12.50" }] },
      { available: true, totals: [{ currency: "USD", amount: "-12.50", formatted: "-$12.50" }] },
      { available: false, totals: [] },
    ];
    for (const balance of balances) {
      const html = renderWidget(summary({
        balance,
        current: { ...base.current, coverage: "not-covered", causes: { hours: null, balance: true } },
      }));
      expect(html).toContain("Pay Balance");
      expect(html).toContain('href="/workers/worker%2F123/ledger/pay"');
      expect(html).toContain('data-blocking="balance"');
      expect(html).toContain("Blocking coverage");
      expect(html).toContain(balance.available ? balance.totals[0].formatted : "Not available");
    }
  });

  it("loads the linked-worker dashboard action for a worker summary", () => {
    dashboardContent.result = { data: summary({ workerId: "staff-worker-456" }), isLoading: false, isError: false };
    const html = renderToStaticMarkup(
      <Router hook={() => ["/", () => {}]}><WorkerBenefitsSummary /></Router>,
    );
    expect(dashboardContent.calls).toContainEqual(["bao-worker-coverage", {}]);
    expect(html).toContain('href="/workers/staff-worker-456/ledger/pay"');
    expect(html).toContain('href="/workers/staff-worker-456/benefits/summary#monthly-coverage-history"');
    expect(html).toContain("Pay Balance");
    expect(html).toContain('data-testid="worker-monthly-coverage-history"');
  });

  it("keeps the selected-worker card action for staff benefits summaries", () => {
    dashboardContent.isStaff = true;
    dashboardContent.result = { data: summary({ workerId: "staff-worker-456" }), isLoading: false, isError: false };
    const html = renderToStaticMarkup(
      <Router hook={() => ["/", () => {}]}><WorkerBenefitsSummary /></Router>,
    );
    expect(dashboardContent.calls).toContainEqual([
      "bao-worker-coverage", { action: "staff-worker", params: { workerId: "staff-worker-456" } },
    ]);
    expect(html).toContain('href="/workers/staff-worker-456/ledger/pay"');
    expect(html).toContain('href="/workers/staff-worker-456/benefits/summary#monthly-coverage-history"');
    expect(html).toContain("Pay Balance");
    expect(html).not.toContain("/workers/signed-in-viewer/ledger/pay");
  });

  it("shows actual covered status, months, exact hours and balance without marking a cause", () => {
    const html = renderWidget(summary());
    expect(html).toContain("February 2027");
    expect(html).toContain("November 2026");
    expect(html).toContain("100 hrs");
    expect(html).toContain("$0.00");
    expect(html).toContain('aria-label="Current coverage"');
    expect(html).toContain('aria-label="Future coverage"');
    expect(html).toContain('aria-label="Coverage confirmed"');
    expect(html).toContain('aria-label="Hours met"');
    expect(html).not.toContain("Blocking coverage");
  });

  it("emphasizes only confirmed blocking causes, not unknown or merely below-threshold hours", () => {
    const base = summary();
    const hours = renderWidget(summary({
      current: {
        ...base.current, coverage: "not-covered",
        hours: { reported: 99.75, required: 100, thresholdMet: false },
        causes: { hours: true, balance: null },
      },
    }));
    expect(hours).toContain('aria-label="Not covered"');
    expect(hours).toContain("99.75 hrs");
    expect(hours).toContain('aria-label="Hours not met"');
    expect(hours).toContain('data-blocking="hours"');
    expect(hours).not.toContain('data-blocking="balance"');

    const balance = renderWidget(summary({
      current: { ...base.current, coverage: "not-covered", causes: { hours: null, balance: true } },
      balance: { available: true, totals: [{ currency: "USD", amount: "-12.50", formatted: "-$12.50" }] },
    }));
    expect(balance).toContain("-$12.50");
    expect(balance).toContain('data-blocking="balance"');
    expect(balance).not.toContain('data-blocking="hours"');

    const nonBlockingBalance = renderWidget(summary({
      balance: { available: true, totals: [{ currency: "USD", amount: "12.50", formatted: "$12.50" }] },
    }));
    expect(nonBlockingBalance).toContain('coverage-first-detail--attention" aria-label="Account balance is non-zero"');
    expect(nonBlockingBalance).not.toContain('data-blocking="balance"');

    const unknown = renderWidget(summary({
      current: { ...base.current, coverage: "not-covered", causes: { hours: false, balance: null } },
    }));
    expect(unknown).not.toContain("Blocking coverage");
  });

  it("keeps future threshold outcomes separate from actual current coverage", () => {
    const base = summary();
    const html = renderWidget(summary({
      current: { ...base.current, coverage: "not-covered", causes: { hours: true, balance: null } },
      future: [
        { ...base.future[0], hours: { reported: 125.25, required: 100, thresholdMet: true }, status: "met" },
        { ...base.future[1], hours: { reported: 100, required: 100, thresholdMet: true }, status: "met" },
      ],
    }));
    expect(html).toContain('aria-label="Not covered"');
    expect(html.match(/aria-label="Hours threshold met"/g)).toHaveLength(2);
    expect(html).toContain("125.25 hrs");
    expect(html).toContain("Hours worked in");
    expect(html).toContain("Hours grant coverage in");
    expect(html).toContain("They are not current coverage decisions");
  });

  it("distinguishes pending, below, stale and unavailable without implying noncoverage", () => {
    const base = summary();
    const future = renderWidget(summary({
      future: [
        { ...base.future[0], status: "pending" },
        { ...base.future[1], status: "below" },
      ],
    }));
    expect(future).toContain('aria-label="Hours threshold pending"');
    expect(future).toContain('aria-label="Hours threshold not met"');
    expect(future).toContain('aria-hidden="true"');
    for (const [coverage, label] of [["stale", "Coverage needs updating"], ["unavailable", "Coverage unavailable"]] as const) {
      const html = renderWidget(summary({ current: { ...base.current, coverage } }));
      expect(html).toContain(`aria-label="${label}"`);
      expect(html).not.toContain('aria-label="Not covered"');
      expect(html).not.toContain("Blocking coverage");
    }
  });

  it("preserves multi-currency balances, empty hours/future, link and contact message in both hosts", () => {
    const base = summary();
    const data = summary({
      current: { ...base.current, hours: null },
      balance: { available: true, totals: [
        { currency: "USD", amount: "4.00", formatted: "$4.00" },
        { currency: "CAD", amount: "3.00", formatted: "$3.00" },
      ] },
      future: [],
    });
    const html = renderWidget(data);
    expect(html).toContain("$4.00, CAD $3.00");
    expect(html).toContain("No future coverage periods to show.");
    expect(html).toContain("of — required");
    expect(html).toContain("—");
    expect(html).toContain('href="/workers/worker%2F123/benefits/summary#monthly-coverage-history"');
    expect(html).toContain("Questions? Contact the fund at (866) 345-5189");
    const sharedPresentation = renderToStaticMarkup(
      <Router hook={() => ["/", () => {}]}><BaoWorkerCoverageView data={data} /></Router>,
    );
    expect(sharedPresentation).toContain("No future coverage periods to show.");
    expect(sharedPresentation).toContain("Questions? Contact the fund at (866) 345-5189");
  });

  it("preserves loading, error, unlinked and unavailable messages", () => {
    dashboardContent.result = { data: null, isLoading: true, isError: false };
    const loading = renderToStaticMarkup(<BaoWorkerCoverage userId="" userRoles={[]} />);
    expect(loading).toContain('aria-busy="true"');
    expect(loading).not.toContain("Pay Balance");
    dashboardContent.result = { data: null, isLoading: false, isError: true };
    const error = renderToStaticMarkup(<BaoWorkerCoverage userId="" userRoles={[]} />);
    expect(error).toContain("Coverage information is temporarily unavailable.");
    expect(error).not.toContain("Pay Balance");
    const unlinked = renderWidget(summary({ state: "unlinked" }));
    expect(unlinked).toContain("Your worker account is not linked");
    expect(unlinked).not.toContain("Pay Balance");
    const unavailable = renderWidget(summary({ state: "unavailable" }));
    expect(unavailable).toContain("Coverage information is unavailable.");
    expect(unavailable).not.toContain("Pay Balance");
  });
});