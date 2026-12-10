// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useQuery } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkerBenefitsHistory from "../../client/src/pages/worker-benefits-history";

vi.mock("@tanstack/react-query", async original => ({
  ...await original<typeof import("@tanstack/react-query")>(), useQuery: vi.fn(),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/components/layouts/WorkerLayout", () => ({
  WorkerLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useWorkerLayout: () => ({ worker: { id: "subscriber-1" } }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
let container: HTMLDivElement;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  container.remove();
  vi.resetAllMocks();
});

describe("covered worker navigation", () => {
  it("links only a resolved source on Benefit History; unresolved and own remain text", async () => {
    vi.mocked(useQuery).mockImplementation(((options: { queryKey: string[] }) => ({
      data: options.queryKey.at(-1) === "benefits" ? [
        { id: "dependent", year: 2026, month: 1, benefit: { name: "Medical" }, employer: { name: "Employer" },
          sourceRelationId: "relation-1",
          sourceRelation: { sourceWorkerId: "source-1", sourceWorkerName: "Taylor", relationTypeName: "Child" } },
        { id: "deleted", year: 2026, month: 2, benefit: { name: "Medical" }, employer: { name: "Employer" },
          sourceRelationId: "deleted-relation", sourceRelation: null },
        { id: "missing", year: 2026, month: 3, benefit: { name: "Medical" }, employer: { name: "Employer" },
          sourceRelationId: "relation-2",
          sourceRelation: { sourceWorkerId: null, sourceWorkerName: "Unknown worker", relationTypeName: "Spouse" } },
        { id: "own", year: 2026, month: 4, benefit: { name: "Medical" }, employer: { name: "Employer" },
          sourceRelationId: null, sourceRelation: null },
      ] : [],
      isLoading: false,
    })) as typeof useQuery);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root!.render(<WorkerBenefitsHistory />));
    const source = (id: string) => container.querySelector(`[data-testid="text-benefit-source-${id}"]`)!;
    expect(source("dependent").textContent).toBe("via Taylor (Child)");
    expect(source("dependent").querySelector("a")?.getAttribute("href")).toBe("/workers/source-1");
    expect(source("deleted").textContent).toBe("via Unknown worker");
    expect(source("missing").textContent).toBe("via Unknown worker (Spouse)");
    expect(source("own").textContent).toBe("Own");
    for (const id of ["deleted", "missing", "own"]) expect(source(id).querySelector("a")).toBeNull();
  });
});
