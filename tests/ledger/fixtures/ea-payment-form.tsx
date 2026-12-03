import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(), toast: vi.fn(), navigate: vi.fn(),
  params: { id: "employer-ea", paymentTypeId: undefined as string | undefined },
  staff: true, components: new Set<string>(),
}));
export { mocks };
vi.mock("wouter", () => ({
  useParams: () => mocks.params, useLocation: () => ["/ea/employer-ea/payments/new", mocks.navigate],
}));
vi.mock("@/components/layouts/EALayout", () => ({ EALayout: ({ children }: any) => children }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { firstName: "Staff", lastName: "Member" }, hasPermission: () => mocks.staff,
    hasComponent: (id: string) => mocks.components.has(id),
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/lib/queryClient", async () => ({
  ...await vi.importActual<typeof import("@/lib/queryClient")>("@/lib/queryClient"), apiRequest: mocks.apiRequest,
}));
vi.mock("@/components/ledger/StatementPicker", () => ({
  StatementPicker: ({ onSelectionsChange }: any) => (
    <button type="button" data-testid="choose-statements" onClick={() => onSelectionsChange([
      { month: 2, year: 2026, amount: "40" }, { month: 1, year: 2026, amount: "60" },
    ])}>Choose statements</button>
  ),
}));

import EAPaymentCreate from "@/pages/ea-payment-create";
import { queryClient } from "@/lib/queryClient";
export { queryClient };

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
export let root: Root;
let container: HTMLDivElement;
export let upload = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
export const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json" },
});
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); });
export async function until(check: () => void) {
  for (let n = 0; n < 100; n++) {
    try { check(); return; } catch (error) { if (n === 99) throw error; await flush(); }
  }
}
export const get = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement;
export async function click(id: string) { await act(async () => get(id).click()); await flush(); }
export async function change(id: string, value: string) {
  await act(async () => {
    const input = get(id) as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
export async function select(name = "check.png") {
  const input = get("input-payment-attachment") as HTMLInputElement;
  const file = new File(["image"], name, { type: "image/png" });
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  return file;
}
export async function render(type?: string) {
  mocks.params.paymentTypeId = type;
  act(() => root.render(<QueryClientProvider client={queryClient}><EAPaymentCreate /></QueryClientProvider>));
  await until(() => expect(get("select-payment-type")?.textContent).toContain(type === "adjustment" ? "Adjustment" : "Check"));
  await change("input-amount", "100.00");
}
export async function submit() {
  await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await flush();
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  mocks.staff = true;
  mocks.components.clear();
  mocks.params.paymentTypeId = undefined;
  vi.clearAllMocks();
  queryClient.clear();
  queryClient.setQueryData(["/api/ledger/ea", "employer-ea"], { id: "employer-ea", accountId: "account", entityType: "employer" });
  queryClient.setQueryData(["/api/ledger/accounts", "account"], { id: "account", currencyCode: "USD" });
  queryClient.setQueryData(["/api/ledger/payment-types"], [
    { id: "check", name: "Check", category: "financial", currencyCode: "USD" },
    { id: "adjustment", name: "Adjustment", category: "adjustment", currencyCode: "USD" },
  ]);
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:preview") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  upload = vi.fn(async (_url: string, _init: RequestInit) => json({ id: "attachment" }));
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "POST" && url.startsWith("/api/entity-files/")) return upload(url, init);
    throw new Error(`Unexpected request ${url}`);
  }));
  mocks.apiRequest.mockResolvedValue({ id: "saved-payment", ledgerNotifications: [
    { type: "created", amount: "100", description: "posted once" },
  ] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  queryClient.clear();
  vi.unstubAllGlobals();
});
