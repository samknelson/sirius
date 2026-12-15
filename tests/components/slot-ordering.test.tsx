import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentBrowserContributions } from "@/lib/component-contributions";
import { componentBrowserContributions } from "@/generated/component-contributions";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ hasComponent: () => true }),
}));

import { ComponentSlot, ComponentWrappers, resolveSlotContributions } from "@/lib/component-contributions";

const Stub = () => null;

describe("component slot ordering", () => {
  it("sorts slot contributions by ascending order, places omitted orders last, and preserves ties", () => {
    const contributions: ComponentBrowserContributions[] = [
      { slots: [{ slot: "s", component: "unordered-a", section: Stub }] },
      { slots: [{ slot: "s", component: "late", order: 20, section: Stub }] },
      { slots: [{ slot: "s", component: "nan-order", order: Number.NaN, section: Stub }] },
      { slots: [{ slot: "s", component: "early", order: 10, section: Stub }] },
      { slots: [{ slot: "s", component: "tie-first", order: 15, section: Stub }] },
      { slots: [{ slot: "s", component: "tie-second", order: 15, section: Stub }] },
      { slots: [{ slot: "s", component: "disabled", order: 1, section: Stub }] },
      { slots: [{ slot: "other", component: "other-slot", order: 0, section: Stub }] },
      { slots: [{ slot: "s", component: "unordered-b", section: Stub }] },
      { slots: [{ slot: "s", component: "negative", order: -5, section: Stub }] },
    ];

    const resolved = resolveSlotContributions(contributions, "s", c => c !== "disabled");
    expect(resolved.map(s => s.component)).toEqual([
      "negative",
      "early",
      "tie-first",
      "tie-second",
      "late",
      "unordered-a",
      "nan-order",
      "unordered-b",
    ]);
  });

  it("orders header.actions with system.mask_mode before debug regardless of discovery order", () => {
    const allEnabled = () => true;
    const forward = resolveSlotContributions(componentBrowserContributions, "header.actions", allEnabled);
    const reversed = resolveSlotContributions([...componentBrowserContributions].reverse(), "header.actions", allEnabled);

    expect(forward.map(s => s.component)).toEqual(["system.mask_mode", "debug"]);
    expect(reversed.map(s => s.component)).toEqual(["system.mask_mode", "debug"]);
  });

  it("renders ComponentSlot and wraps ComponentWrappers using resolved slot order", () => {
    const original = componentBrowserContributions.slice();
    try {
      const First = () => <span>first</span>;
      const Second = () => <span>second</span>;
      const Outer = ({ children }: { children?: React.ReactNode }) => <div data-wrap="outer">{children}</div>;
      const Inner = ({ children }: { children?: React.ReactNode }) => <div data-wrap="inner">{children}</div>;

      componentBrowserContributions.push(
        {
          slots: [
            { slot: "test.ordered.slot", component: "b", order: 20, section: Second },
            { slot: "test.ordered.wrap", component: "b", order: 20, section: Inner },
          ],
        },
        {
          slots: [
            { slot: "test.ordered.slot", component: "a", order: 10, section: First },
            { slot: "test.ordered.wrap", component: "a", order: 10, section: Outer },
          ],
        },
      );

      expect(renderToStaticMarkup(<ComponentSlot name="test.ordered.slot" props={{}} />)).toBe(
        "<span>first</span><span>second</span>",
      );
      expect(
        renderToStaticMarkup(
          <ComponentWrappers name="test.ordered.wrap" props={{}}>
            <em>body</em>
          </ComponentWrappers>,
        ),
      ).toBe('<div data-wrap="outer"><div data-wrap="inner"><em>body</em></div></div>');
    } finally {
      componentBrowserContributions.length = 0;
      componentBrowserContributions.push(...original);
    }
  });
});
