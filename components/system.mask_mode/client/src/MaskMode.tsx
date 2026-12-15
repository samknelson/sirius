import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { PersonalDisplayContext, type PersonalDisplayContextValue } from "@/privacy/PersonalDisplay";
import { MASK_MODE_COMPONENT_ID, MASK_MODE_PERMISSION } from "../../shared/component";
import { maskPersonal } from "../../shared/mask-mode";

interface State {
  enabled: boolean;
  mode: "on" | "off";
  revision: number;
  canToggle: boolean;
}
interface DisplayState extends State {
  error: string;
  busy: boolean;
  refresh(): Promise<void>;
  toggle(): Promise<void>;
}

const INITIAL: State = { enabled: false, mode: "off", revision: 0, canToggle: false };
const MaskContext = createContext<DisplayState>({
  ...INITIAL,
  error: "",
  busy: false,
  refresh: async () => {},
  toggle: async () => {},
});

/**
 * Mounted only when the user is authenticated, the component is enabled, and
 * the user holds the `system.mask_mode` permission. Uses initial fetch,
 * BroadcastChannel cross-tab invalidation, and `pageshow` refresh — no
 * background polling timer.
 */
function ActiveMaskModeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(INITIAL);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const generation = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  const unloading = useRef(false);

  const refresh = useCallback(async () => {
    if (unloading.current) return;
    const token = ++generation.current;
    const controller = new AbortController();
    inFlight.current?.abort();
    inFlight.current = controller;
    const signal = typeof AbortSignal.any === "function"
      ? AbortSignal.any([controller.signal, AbortSignal.timeout(4000)])
      : controller.signal;
    try {
      const response = await fetch("/api/mask-mode/state", { credentials: "same-origin", cache: "no-store", signal });
      if (response.status === 403) {
        const body = await response.json().catch(() => null);
        if (token !== generation.current || unloading.current) return;
        if (body?.error === "component_disabled") {
          setState(INITIAL);
          setError("");
          return;
        }
        throw new Error();
      }
      if (!response.ok) throw new Error();
      const next = await response.json();
      if (!["on", "off"].includes(next.mode) || typeof next.enabled !== "boolean") throw new Error();
      if (token !== generation.current || unloading.current) return;
      setState(next);
      setError("");
    } catch {
      if (unloading.current || controller.signal.aborted) return;
      if (token === generation.current) setError("Mask Mode state unavailable. Screen masking is not confirmed.");
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
      if (token === generation.current && !unloading.current) setLoaded(true);
    }
  }, []);

  useEffect(() => {
    unloading.current = false;
    void refresh();
    channel.current = typeof BroadcastChannel === "function" ? new BroadcastChannel("sirius-screen-mask") : null;
    // Broadcast only an invalidation, never preferences/person data. Each tab
    // rereads its own cookie-bound login, so other logins cannot inherit state.
    const sync = () => {
      unloading.current = false;
      void refresh();
    };
    const onUnload = () => {
      unloading.current = true;
      inFlight.current?.abort();
    };
    channel.current?.addEventListener("message", sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onUnload);
    return () => {
      generation.current++;
      inFlight.current?.abort();
      channel.current?.close();
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("pagehide", onUnload);
    };
  }, [refresh]);

  const toggle = async () => {
    if (busy || !state.canToggle) return;
    if (!window.confirm(state.mode === "on"
      ? "Turn screen masking OFF? Structured personal fields will be shown normally."
      : "Turn screen masking ON? Only structured personal displays are masked. Notes, files, photographs, messages, templates, raw browser data and downloads remain unchanged. This is not de-identification or a security certification.")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/mask-mode/state", {
        method: "POST",
        credentials: "same-origin",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: state.mode === "on" ? "off" : "on", revision: state.revision }),
      });
      if (!response.ok) throw new Error();
      await refresh();
      channel.current?.postMessage("changed");
    } catch {
      if (unloading.current) return;
      await refresh();
      if (!unloading.current) {
        setError("Mask Mode change was not confirmed. Check the indicator and retry before recording.");
      }
    } finally {
      if (!unloading.current) setBusy(false);
    }
  };

  const displayValue = useMemo<PersonalDisplayContextValue>(
    () => ({ provided: true, active: state.mode === "on", format: maskPersonal }),
    [state.mode],
  );

  return (
    <MaskContext.Provider value={{ ...state, error, busy, refresh, toggle }}>
      <PersonalDisplayContext.Provider value={displayValue}>
        {loaded ? children : <div role="status" className="p-4">Checking screen masking preference…</div>}
        {state.mode === "on" && (
          <div
            role="status"
            data-testid="mask-mode-on-indicator"
            className="pointer-events-none fixed bottom-2 left-2 z-[1000] rounded border bg-background px-3 py-1 text-xs font-bold shadow"
          >
            Mask Mode ON — screen only
          </div>
        )}
      </PersonalDisplayContext.Provider>
    </MaskContext.Provider>
  );
}

/**
 * Auth- and permission-gated provider. Anonymous users and authenticated users
 * lacking `system.mask_mode` pass straight through with zero requests, timers,
 * listeners, or display overlays.
 */
export function MaskModeProvider({ children }: { children: ReactNode }) {
  const { user, hasComponent, hasPermission } = useAuth();
  if (!user || !hasComponent(MASK_MODE_COMPONENT_ID) || !hasPermission(MASK_MODE_PERMISSION)) {
    return <>{children}</>;
  }
  return <ActiveMaskModeProvider>{children}</ActiveMaskModeProvider>;
}

export const useMaskMode = () => useContext(MaskContext);

export function MaskModeControl() {
  const { enabled, mode, canToggle, error, busy, toggle } = useMaskMode();
  if (!enabled || (!canToggle && mode !== "on")) return null;

  const isOn = mode === "on";
  const baseLabel = isOn ? "Mask Mode ON — screen only" : "Mask Mode OFF";
  const label = error ? `${baseLabel} — ${error}` : baseLabel;
  const disabled = busy || !canToggle;
  const Icon = isOn ? EyeOff : Eye;
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={`relative ${isOn ? "text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300" : "text-muted-foreground"} ${disabled ? "pointer-events-none" : ""}`}
      data-testid="button-mask-mode"
      aria-label={label}
      aria-pressed={isOn}
      aria-busy={busy || undefined}
      disabled={disabled}
      onClick={() => void toggle()}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      {error && (
        <span
          data-testid="mask-mode-error-indicator"
          aria-hidden="true"
          className="pointer-events-none absolute top-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-background text-amber-600 dark:text-amber-400"
        >
          <AlertCircle className="h-3.5 w-3.5" />
        </span>
      )}
    </Button>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {disabled
          ? <span role="group" tabIndex={0} aria-label={label} title={label} className="inline-flex">{button}</span>
          : button}
      </TooltipTrigger>
      <TooltipContent side="bottom" className={error ? "max-w-xs" : undefined}>
        <span className="block">{baseLabel}{busy ? " — updating" : ""}</span>
        {error && <>{" "}<span className="mt-1 block text-destructive">{error}</span></>}
      </TooltipContent>
    </Tooltip>
  );
}
