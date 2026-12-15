// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PersonalText } from "@/privacy/PersonalDisplay";
import { PersonalInput } from "@/privacy/PersonalInput";
import { MASK_MODE_COMPONENT_ID, MASK_MODE_PERMISSION } from "../../shared/component";
import { maskName, maskSsn, maskId, maskEmail, maskPersonal } from "../../shared/mask-mode";
import {
  MaskModeProvider,
  MaskModeControl,
  maskModeStorageKey,
  readStoredMaskMode,
  writeStoredMaskMode,
  clearStoredMaskMode,
} from "../../client/src/MaskMode";

const authState = vi.hoisted(() => ({
  user: null as { id: string } | null,
  components: [] as string[],
  permissions: [] as string[],
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: authState.user,
    hasComponent: (id: string) => authState.components.includes(id),
    hasPermission: (perm: string) => authState.permissions.includes(perm),
  }),
}));

describe("screen-only formatting", () => {
  it("retains the approved fragments and separators deterministically", () => {
    expect(maskName("Morgan Lancaster")).toBe("M***** L********");
    expect(maskSsn("123-45-6789")).toBe("1**-**-****");
    expect(maskPersonal("(415) 555-1234", "phone")).toBe("(4**) ***-****");
    expect(maskEmail("morgan@gmail.com")).toBe("m*****@gmail.com");
    expect(maskPersonal("12/31/1980", "dob")).toBe("1*/**/****");
    expect(maskId("ABC-123 45")).toBe("A**-*** **");
  });

  it("handles absent, short, malformed, Unicode and already formatted values without raw fallback", () => {
    for (const value of ["", "Not set", "No name set", "N/A", "—", "Unknown worker"]) {
      expect(maskName(value)).toBe(value);
    }
    expect(maskName(null)).toBe("");
    expect(maskName("李明 Éva O'Neil")).toBe("李* É** O'****");
    expect(maskName("M***** L********")).toBe("M***** L********");
    expect(maskId("A")).toBe("A");
    expect(maskSsn("not-valid")).toBe("n**-*****");
    expect(maskEmail("malformed")).toBe("m********");
    expect(maskPersonal("Invalid", "dob")).toBe("I******");
    expect(maskPersonal("Nov 12, 1980", "dob")).toBe("Nov 1*, ****");
    expect(maskEmail("a+b@example.invalid")).toBe("a+*@example.invalid");
  });
});

describe("browser sessionStorage helpers", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("scopes Mask Mode state per user and defaults to off", () => {
    expect(readStoredMaskMode("user-a")).toBe("off");
    writeStoredMaskMode("user-a", "on");
    expect(readStoredMaskMode("user-a")).toBe("on");
    expect(readStoredMaskMode("user-b")).toBe("off");
    expect(window.sessionStorage.getItem(maskModeStorageKey("user-a"))).toBe("on");

    writeStoredMaskMode("user-a", "off");
    expect(readStoredMaskMode("user-a")).toBe("off");
    expect(window.sessionStorage.getItem(maskModeStorageKey("user-a"))).toBeNull();

    writeStoredMaskMode("user-a", "on");
    clearStoredMaskMode("user-a");
    expect(readStoredMaskMode("user-a")).toBe("off");
  });

  it("fails safely to off if storage throws", () => {
    const broken = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    expect(readStoredMaskMode("user-a", broken)).toBe("off");
    expect(() => writeStoredMaskMode("user-a", "on", broken)).not.toThrow();
    expect(() => clearStoredMaskMode("user-a", broken)).not.toThrow();
  });
});

describe("client-only MaskModeProvider and MaskModeControl", () => {
  let container: HTMLDivElement;
  let root: Root;
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let confirmSpy: ReturnType<typeof vi.spyOn>;

  const renderFixture = () => {
    act(() => {
      root.render(
        <TooltipProvider>
          <MaskModeProvider>
            <MaskModeControl />
            <div data-testid="worker-name"><PersonalText kind="name">Morgan Lancaster</PersonalText></div>
            <div data-testid="worker-ssn"><PersonalText kind="ssn">123-45-6789</PersonalText></div>
            <PersonalInput id="given" defaultValue="Morgan" />
          </MaskModeProvider>
        </TooltipProvider>,
      );
    });
  };

  beforeEach(() => {
    window.sessionStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Mask Mode must never call fetch"));
    confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    fetchSpy.mockRestore();
    confirmSpy.mockRestore();
  });

  it("hides control, passes through PII, and makes zero requests when component is disabled", () => {
    writeStoredMaskMode("user-1", "on");
    authState.user = { id: "user-1" };
    authState.components = [];
    authState.permissions = [MASK_MODE_PERMISSION];

    renderFixture();

    expect(container.querySelector('[data-testid="button-mask-mode"]')).toBeNull();
    expect(container.querySelector('[data-testid="mask-mode-on-indicator"]')).toBeNull();
    expect(container.querySelector('[data-testid="worker-name"]')?.textContent).toBe("Morgan Lancaster");
    expect(container.querySelector('[data-testid="worker-ssn"]')?.textContent).toBe("123-45-6789");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("hides control, ignores stored flag, and makes zero requests when permission is missing", () => {
    writeStoredMaskMode("user-1", "on");
    authState.user = { id: "user-1" };
    authState.components = [MASK_MODE_COMPONENT_ID];
    authState.permissions = ["staff"];

    renderFixture();

    expect(container.querySelector('[data-testid="button-mask-mode"]')).toBeNull();
    expect(container.querySelector('[data-testid="worker-name"]')?.textContent).toBe("Morgan Lancaster");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("toggles purely in browser sessionStorage, masks PII on screen, isolates users, and clears on logout with zero server requests", () => {
    authState.user = { id: "user-1" };
    authState.components = [MASK_MODE_COMPONENT_ID];
    authState.permissions = [MASK_MODE_PERMISSION];

    renderFixture();

    const button = container.querySelector('[data-testid="button-mask-mode"]') as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    expect(button?.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector('[data-testid="worker-name"]')?.textContent).toBe("Morgan Lancaster");

    // Cancel confirmation leaves mode OFF
    confirmSpy.mockReturnValueOnce(false);
    act(() => button!.click());
    expect(container.querySelector('[data-testid="worker-name"]')?.textContent).toBe("Morgan Lancaster");
    expect(readStoredMaskMode("user-1")).toBe("off");

    // Accept confirmation turns mode ON immediately in sessionStorage
    act(() => button!.click());
    expect(button?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector('[data-testid="mask-mode-on-indicator"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="worker-name"]')?.textContent).toBe("M***** L********");
    expect(container.querySelector('[data-testid="worker-ssn"]')?.textContent).toBe("1**-**-****");
    expect(container.querySelector("#given")?.getAttribute("data-screen-masked")).toBe("true");
    expect((container.querySelector("#given") as HTMLInputElement).value).toBe("Morgan");
    expect(readStoredMaskMode("user-1")).toBe("on");

    // Switching to another signed-in user does not inherit user-1's ON state
    authState.user = { id: "user-2" };
    renderFixture();
    expect(container.querySelector('[data-testid="worker-name"]')?.textContent).toBe("Morgan Lancaster");
    expect(readStoredMaskMode("user-2")).toBe("off");

    // Returning to user-1 restores their browser session state
    authState.user = { id: "user-1" };
    renderFixture();
    expect(container.querySelector('[data-testid="worker-name"]')?.textContent).toBe("M***** L********");

    // Session logout clears browser sessionStorage and turns Mask Mode OFF
    act(() => { window.dispatchEvent(new Event("auth:session-ended")); });
    expect(container.querySelector('[data-testid="worker-name"]')?.textContent).toBe("Morgan Lancaster");
    expect(readStoredMaskMode("user-1")).toBe("off");

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
