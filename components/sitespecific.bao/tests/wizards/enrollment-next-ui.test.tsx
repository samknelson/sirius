// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { FrameworkWizardBody } from "@/components/wizards/framework/FrameworkWizardBody";
import type { WizardManifest, WizardStepManifest } from "@/components/wizards/framework/types";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/queryClient", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/queryClient")>(),
  apiRequest: vi.fn(async () => new Response("{}")),
}));
vi.mock("@/plugins/wizards/registry", async () => {
  const { CobraCoveredPeopleStep } = await import("../../client/src/plugins/wizards/bao_cobra_enrollment/CobraCoveredPeopleStep");
  return { wizardComponentRegistry: { resolve: (name: string) =>
    name.endsWith("CobraCoveredPeopleStep") ? CobraCoveredPeopleStep : () => null,
  } };
});
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const request = vi.mocked(apiRequest);
const scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");

describe("COBRA Next persists the live covered-people selection", () => {
  let container: HTMLDivElement;
  let root: Root;
  const button = (id: string) => container.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
  const next = () => button("button-next-step");
  const click = async (element: HTMLElement) => act(async () => { element.click(); });
  async function render(wizardId: string) {
    const step: WizardStepManifest = {
      id: "covered_people", component: "bao_cobra_enrollment:CobraCoveredPeopleStep",
      name: "Covered People", kind: "custom", state: "completed", submitOnNext: true,
    };
    const manifest: WizardManifest = {
      wizardType: "enrollment", displayName: "Enrollment", description: "", isReport: false,
      currentStep: step.id, steps: [
        { id: "before", name: "Before", kind: "custom", state: "completed" }, step,
        { id: "review", name: "Review", kind: "review", state: "pending" },
      ],
    };
    await act(async () => root.render(<QueryClientProvider client={queryClient}>
      <FrameworkWizardBody wizardId={wizardId} wizardType="bao_cobra_enrollment"
        manifest={manifest} data={{
          workerName: "Fictional Subscriber", isSubscriberCase: true, selectedRelationIds: [],
        }} />
    </QueryClientProvider>));
  }
  beforeEach(() => {
    Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
    queryClient.clear();
    vi.clearAllMocks();
    request.mockResolvedValue(new Response("{}"));
    vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    queryClient.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (scrollIntoViewDescriptor) Object.defineProperty(Element.prototype, "scrollIntoView", scrollIntoViewDescriptor);
    else delete (Element.prototype as any).scrollIntoView;
  });
  it("saves through Next and never treats missing data as a verified empty list", async () => {
    await render("cobra-missing-people");
    expect(next().disabled).toBe(true);
    queryClient.setQueryData(["/api/wizards/cobra-people/dispatch/covered_people/data"], {
      records: [{ relationId: "relation-1", name: "Fictional Dependent", relationTypeName: "Spouse" }],
      pricing: { coveredLives: 1, tier: "1", lines: [], monthlyTotal: null },
    });
    await render("cobra-people");
    expect(next().disabled).toBe(false);
    await click(button("checkbox-dependent-relation-1"));
    expect(container.querySelector('[data-testid="text-pending-covered-people-price"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="button-save-covered-people"]')).toBeNull();
    await click(next());
    expect(request.mock.calls[0][1]).toContain("/covered_people/submit");
    expect(request.mock.calls[0][2]).toEqual({ input: { relationIds: ["relation-1"] } });
    expect(request.mock.calls[1][1]).toContain("/navigate");
  });
});
