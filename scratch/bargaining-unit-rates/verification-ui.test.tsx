// Render-only isolated checks; no login bypass and no shared data mutations.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  enabled: false,
  rateError: null as Error | null,
  accountError: null as Error | null,
  queries: vi.fn(),
}));
vi.mock("../../client/src/contexts/AuthContext", () => ({
  useAuth: () => ({ hasComponent: () => state.enabled }),
}));
vi.mock("../../client/src/components/layouts/BargainingUnitLayout", () => ({
  BargainingUnitLayout: ({ children }: any) => children,
  useBargainingUnitLayout: () => ({
    bargainingUnit: { id: "unit", siriusId: "unit", name: "Sample Unit", data: { icon: "Star" } },
  }),
}));
vi.mock("../../client/src/components/ui/icon-picker", () => ({ IconPicker: () => null }));
vi.mock("../../client/src/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("../../client/src/lib/queryClient", () => ({
  queryClient: { invalidateQueries: vi.fn() },
  apiRequest: vi.fn(),
  getApiErrorMessage: (error: Error | null, fallback: string) => error?.message || fallback,
}));
vi.mock("wouter", () => ({ useLocation: () => ["/bargaining-units/unit/edit", vi.fn()] }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQuery: (options: any) => {
    state.queries(options.queryKey);
    const accounts = options.queryKey[0] === "/api/ledger/accounts";
    return {
      isLoading: false,
      error: accounts ? state.accountError : state.rateError,
      data: accounts ? [{ id: "account-original", name: "Existing Account", isActive: true }] :
        { "account-original": [{ name: "Standard", rate: 27.35 }] },
    };
  },
}));

import BargainingUnitEditPage from "../../client/src/pages/bargaining-unit-edit";

beforeEach(() => {
  state.enabled = false;
  state.rateError = state.accountError = null;
  state.queries.mockClear();
});

it("offers ordinary edits but mounts no rate/account queries without Ledger", () => {
  const html = renderToStaticMarkup(<BargainingUnitEditPage />);
  expect(html).toContain("Save Changes");
  expect(html).toContain("Saved rates are preserved");
  expect(html).not.toContain("button-add-rate");
  expect(state.queries).not.toHaveBeenCalled();
});

it("offers the named saved rate and controls when Ledger is enabled", () => {
  state.enabled = true;
  const html = renderToStaticMarkup(<BargainingUnitEditPage />);
  expect(html).toContain("Existing Account");
  expect(html).toContain("Standard");
  expect(html).toContain("$27.35");
  expect(html).toContain("button-add-rate");
  expect(state.queries).toHaveBeenCalledWith(["/api/bargaining-units", "unit", "rates"]);
});

it.each(["rate", "account"])("shows an honest failure without rate controls on %s load failure", failure => {
  state.enabled = true;
  if (failure === "rate") state.rateError = new Error("Ledger unavailable");
  else state.accountError = new Error("Account lookup failed");
  const html = renderToStaticMarkup(<BargainingUnitEditPage />);
  expect(html).toContain('role="alert"');
  expect(html).toContain("Saved rates have not been changed");
  expect(html).toContain("Save Changes");
  expect(html).not.toContain("button-add-rate");
  expect(html).not.toContain("row-rate-");
});
