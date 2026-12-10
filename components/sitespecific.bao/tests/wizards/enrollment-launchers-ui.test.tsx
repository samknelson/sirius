// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ hasPermission: () => false, hasComponent: () => true }),
}));
vi.mock("@/hooks/use-access-check", () => ({
  useAccessCheck: () => ({ canAccess: true, isLoading: false, isError: false }),
}));
vi.mock("@/components/layouts/WorkerLayout", () => ({
  WorkerLayout: ({ children }: any) => children,
  useWorkerLayout: () => ({ worker: { id: "own-worker" } }),
}));
vi.mock("wouter", () => ({
  Link: ({ children }: any) => <span>{children}</span>,
  useLocation: () => ["/workers/own-worker/sitespecific/bao/cobra", vi.fn()],
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/wizards/WizardLauncher", () => ({
  WizardLauncher: ({ entityId, type }: any) => <button data-testid="cobra-launcher"
    data-entity={entityId} data-type={type}>Elect COBRA Coverage</button>,
}));
import WorkerCobraPage from "../../client/src/pages/worker-sitespecific-bao-cobra";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
const flush = async () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
const button = () => container.querySelector('[data-testid="cobra-launcher"]') as HTMLButtonElement | null;
beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  container.remove();
});

describe("COBRA's existing worker launcher", () => {
  async function renderCobra({ elected = false, deadline = "2099-01-01", closed = false, fails = false } = {}) {
    client.setDefaultOptions({ queries: { retry: false, queryFn: async () => {
      if (fails) throw new Error("Case lookup failed");
      return { cases: [{ case: { id: "case", statusClosed: closed, lastDayToElectYmd: deadline,
        electionMadeYmd: elected ? "2026-01-01" : null }, asOfYmd: "2026-11-01", coverage: [], payment: null }] };
    } } });
    await act(async () => root.render(<QueryClientProvider client={client}><WorkerCobraPage /></QueryClientProvider>));
    await flush();
    await flush();
  }
  it("keeps the worker entity and COBRA type on an electable case", async () => {
    await renderCobra();
    expect(button()?.dataset.entity).toBe("own-worker");
    expect(button()?.dataset.type).toBe("bao_cobra_enrollment");
  });
  it.each([{ elected: true }, { deadline: "2000-01-01" }, { closed: true }, { fails: true }])(
    "does not offer unverified or unavailable cases: %j", async options => {
      await renderCobra(options);
      expect(button()).toBeNull();
    },
  );
});
