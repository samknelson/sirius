// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildMonthlyLaunchSchema } from "../../server/plugins/wizards/plugins/monthly-launch-schema";

const apiRequestMock = vi.fn();
vi.mock("@/lib/queryClient", () => ({
  apiRequest: (...args: unknown[]) => apiRequestMock(...args),
  queryClient: { invalidateQueries: vi.fn() },
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("wouter", () => ({
  useLocation: () => ["/employers/emp-1/wizards", vi.fn()],
}));
vi.mock("@/components/layouts/EmployerLayout", () => ({
  EmployerLayout: ({ children }: any) => children,
  useEmployerLayout: () => ({ employer: { id: "emp-1", name: "Acme" } }),
}));
vi.mock("@/lib/component-contributions", () => ({
  ComponentWrappers: ({ children }: any) => children,
}));

import { WizardLauncher } from "@/components/wizards/WizardLauncher";
import EmployerWizardsPage from "@/pages/employer-wizards";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof (globalThis as any).ResizeObserver === "undefined") {
  (globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

const flush = async () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  container.remove();
  vi.restoreAllMocks();
});

describe("WizardLauncher monthly defaults", () => {
  it("prefills Work Year and Work Month with previous calendar month and submits cleanly without editing", async () => {
    const schema = buildMonthlyLaunchSchema({
      yearTitle: "Work Year",
      monthTitle: "Work Month",
      yearDescription: "Calendar year in which the hours were worked.",
      monthDescription: "Calendar month in which the hours were worked.",
      now: new Date(2026, 11, 13),
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ schema }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    apiRequestMock.mockResolvedValue({ id: "wiz-1", type: "bao_monthly_hours" });
    const onCreated = vi.fn();

    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <WizardLauncher
            inline
            type="bao_monthly_hours"
            entityId="emp-1"
            onCreated={onCreated}
          />
        </QueryClientProvider>,
      ),
    );
    await flush();
    await flush();

    expect(container.textContent).toContain("Work Year");
    expect(container.textContent).toContain("Work Month");

    const yearInput = container.querySelector('input[id="root_year"]') as HTMLInputElement;
    expect(yearInput?.value).toBe("2026");

    const monthTrigger = container.querySelector('[data-testid="select-root_month"]') as HTMLElement;
    expect(monthTrigger?.textContent).toContain("November");
    expect(monthTrigger?.textContent).not.toBe("11");

    const submitBtn = container.querySelector('[data-testid="button-confirm-create"]') as HTMLButtonElement;
    await act(async () => {
      submitBtn.click();
    });
    await flush();

    expect(apiRequestMock).toHaveBeenCalledWith("POST", "/api/wizards", {
      type: "bao_monthly_hours",
      status: "draft",
      entityId: "emp-1",
      data: { launchArguments: { year: 2026, month: 11 } },
    });
    expect(onCreated).toHaveBeenCalledWith({ id: "wiz-1", type: "bao_monthly_hours" });
  });

  it("lets explicit caller defaults override schema defaults in dialog mode (correction creation)", async () => {
    const schema = buildMonthlyLaunchSchema({
      yearTitle: "Work Year",
      monthTitle: "Work Month",
      now: new Date(2026, 11, 13),
      extraRequired: ["confirmCorrectionFile"],
      extraProperties: {
        confirmCorrectionFile: {
          type: "boolean",
          title: "I have a correction file to upload.",
          const: true,
        },
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ schema }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <WizardLauncher
            type="bao_monthly_hours_correction"
            entityId="emp-1"
            defaults={{ year: 2026, month: 9 }}
            dialogTitle="Add a correction"
          />
        </QueryClientProvider>,
      ),
    );
    await flush();
    await flush();

    const trigger = container.querySelector('[data-testid="button-create-wizard"]') as HTMLButtonElement;
    await act(async () => {
      trigger.click();
    });
    await flush();

    const yearInput = document.body.querySelector('input[id="root_year"]') as HTMLInputElement;
    expect(yearInput?.value).toBe("2026");

    const monthTrigger = document.body.querySelector('[data-testid="select-root_month"]') as HTMLElement;
    expect(monthTrigger?.textContent).toContain("September");
  });

  it("keeps un-defaulted oneOf fields (Local 26 File Format) unselected on open", async () => {
    const schema = buildMonthlyLaunchSchema({
      yearTitle: "Statement Year",
      monthTitle: "Statement Month",
      now: new Date(2026, 11, 13),
      extraRequired: ["format"],
      extraProperties: {
        format: {
          type: "string",
          title: "File Format",
          oneOf: [
            { const: "marriott_s2", title: "Marriott S2" },
            { const: "generic", title: "Generic (column-mapped)" },
          ],
        },
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ schema }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <WizardLauncher inline type="gbhe_local26_hourly" entityId="emp-1" />
        </QueryClientProvider>,
      ),
    );
    await flush();
    await flush();

    const monthTrigger = container.querySelector('[data-testid="select-root_month"]') as HTMLElement;
    expect(monthTrigger?.textContent).toContain("November");

    const formatTrigger = container.querySelector('[data-testid="select-root_format"]') as HTMLElement;
    expect(formatTrigger?.textContent).not.toContain("Marriott S2");
  });
});

describe("EmployerWizards timezone-independent month badge", () => {
  it("renders November 2026 for month 11 even when Date.toLocaleString shifts west of UTC", async () => {
    const localeSpy = vi
      .spyOn(Date.prototype, "toLocaleString")
      .mockReturnValue("October");

    client.setQueryData(["/api/wizard-types"], [
      {
        name: "bao_monthly_hours",
        displayName: "BAO Monthly Hours Upload",
        entityType: "employer",
        isMonthly: true,
      },
    ]);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: "wiz-nov",
            type: "bao_monthly_hours",
            status: "draft",
            date: "2026-12-13T12:00:00.000Z",
            entityId: "emp-1",
            data: { launchArguments: { year: 2026, month: 11 } },
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <EmployerWizardsPage />
        </QueryClientProvider>,
      ),
    );
    await flush();
    await flush();

    const row = container.querySelector('[data-testid="wizard-item-wiz-nov"]');
    expect(row?.textContent).toContain("November 2026");
    expect(row?.textContent).not.toContain("October 2026");
    expect(localeSpy).not.toHaveBeenCalled();
  });
});
