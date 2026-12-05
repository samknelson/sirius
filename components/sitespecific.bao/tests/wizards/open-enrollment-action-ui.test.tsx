// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  enabled: true, access: true, checking: false, checked: [] as string[],
  mode: "eligible", navigate: vi.fn(),
  create: vi.fn(async () => ({ id: "open-draft" })),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ hasComponent: (id: string) => id === "trust.benefits" || id === "trust.elections" || (state.enabled && id === "sitespecific.bao") }),
}));
vi.mock("@/hooks/use-access-check", () => ({
  useAccessCheck: (policy: string, id: string) => {
    state.checked = [policy, id];
    return { canAccess: state.access, isLoading: state.checking, isError: false };
  },
}));
vi.mock("wouter", () => ({ useLocation: () => ["/workers/own-worker/elections/current", state.navigate] }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/queryClient", () => ({ apiRequest: state.create }));
import { EnrollmentLaunchers } from "../../../trust.elections/client/src/components/trust/EnrollmentLaunchers";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
let settle: (() => void) | undefined;
const fetchMock = vi.fn();
const button = () => container.querySelector('[data-testid="button-open-enrollment-wizard"]') as HTMLButtonElement | null;
const flush = async () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
async function render() {
  await act(async () => root.render(<QueryClientProvider client={client}>
    <EnrollmentLaunchers workerId="own-worker" />
  </QueryClientProvider>));
  await flush();
  await flush();
}
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, { enabled: true, access: true, checking: false, mode: "eligible", checked: [] });
  settle = undefined;
  fetchMock.mockImplementation(async (url: string) => {
    const owned = url.endsWith("/open-enrollment-eligibility");
    if (owned && state.mode === "pending") await new Promise<void>(resolve => { settle = resolve; });
    return new Response(JSON.stringify({
      eligible: !owned || state.mode !== "refused", planYear: owned ? 2027 : undefined,
      reason: owned && state.mode === "refused" ? "Open Enrollment is not currently open." : undefined,
    }), { status: owned && state.mode === "error" ? 500 : 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  settle?.();
  await act(async () => root.unmount());
  client.clear();
  container.remove();
  vi.unstubAllGlobals();
});

describe("owned Open Enrollment action in the shared launcher slot", () => {
  it("offers the plan year and starts an explicitly worker-scoped draft", async () => {
    await render();
    expect(state.checked).toEqual(["worker.mine", "own-worker"]);
    expect(button()?.textContent).toBe("Open Enrollment 2027");
    expect(button()?.disabled).toBe(false);
    await act(async () => button()!.click());
    expect(state.create).toHaveBeenCalledWith("POST", "/api/wizards", {
      type: "open_enrollment_enrollment", entityId: "own-worker", status: "draft",
      data: { launchArguments: { workerId: "own-worker" } },
    });
    expect(state.navigate).toHaveBeenCalledWith("/wizards/open-draft");
  });
  it("does not render or fetch its action when disabled, while retaining core actions", async () => {
    state.enabled = false;
    await render();
    expect(button()).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith("/open-enrollment-eligibility"))).toBe(false);
    expect(container.querySelector('[data-testid="button-enrollment-wizard"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="button-life-event-wizard"]')).not.toBeNull();
  });
  it.each(["pending", "error", "refused"])("does not permit launch on %s availability", async mode => {
    state.mode = mode;
    await render();
    expect(button()?.disabled).toBe(true);
    expect(state.create).not.toHaveBeenCalled();
    expect(container.textContent).toContain(mode === "pending" ? "Checking availability"
      : mode === "error" ? "Availability could not be checked" : "Open Enrollment is not currently open.");
  });
  it.each(["pending", "refused"])("does not bypass %s worker ownership", async mode => {
    state.checking = mode === "pending";
    state.access = false;
    await render();
    expect(button()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.create).not.toHaveBeenCalled();
  });
  it("stays absent if disabled while an availability answer is in flight", async () => {
    state.mode = "pending";
    await render();
    expect(button()?.disabled).toBe(true);
    state.enabled = false;
    await render();
    await act(async () => { settle!(); });
    await flush();
    expect(button()).toBeNull();
    expect(state.create).not.toHaveBeenCalled();
  });
});
