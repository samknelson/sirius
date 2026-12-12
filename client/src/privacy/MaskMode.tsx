import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { maskPersonal, type PersonalField } from "@shared/privacy/mask-mode";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";

export const MASK_COMPONENT_ID = "system.mask_mode";

interface State {
  enabled: boolean;
  mode: "on" | "off";
  revision: number;
  canToggle: boolean;
}
/** Why the latest check failed. Kept for the warning and the console. */
export type MaskCheckFailure = { kind: "timeout" | "network" | "http" | "invalid"; status?: number };
/** Auth facts reported from inside the auth provider; null = not known yet. */
export interface MaskIdentityHint { key: string; signedIn: boolean; componentEnabled: boolean }
interface DisplayState extends State {
  /** False until the server has answered for the current page/session. */
  confirmed: boolean;
  error: string;
  busy: boolean;
  failure: MaskCheckFailure | null;
  refresh(): Promise<void>;
  /** Refresh this tab and tell other tabs of the same browser to re-read. */
  invalidate(): Promise<void>;
  toggle(): Promise<void>;
  reportIdentity(hint: MaskIdentityHint): void;
}
const INITIAL: State = { enabled: false, mode: "off", revision: 0, canToggle: false };
const MaskContext = createContext<DisplayState>({ ...INITIAL, confirmed: false, error: "", busy: false, failure: null,
  refresh: async () => {}, invalidate: async () => {}, toggle: async () => {}, reportIdentity: () => {} });

const CHANNEL = "sirius-screen-mask";
const ATTEMPT_TIMEOUT_MS = 5000;
/** Quiet retries before a check counts as failed. */
const RETRY_DELAYS_MS = [750, 2000];
/** After a failed check: quiet recovery, stopped by the first success. */
const RECOVERY_DELAYS_MS = [10_000, 20_000, 40_000, 60_000];
/** The startup gate never holds the page longer than this. */
const STARTUP_GATE_MS = 4000;
/** Returning to a tab re-checks only after it was hidden this long… */
const HIDDEN_RECHECK_MS = 60_000;
/** …and at most this often. */
const VISIBLE_RECHECK_THROTTLE_MS = 30_000;

class CheckFailed extends Error {
  constructor(readonly failure: MaskCheckFailure) { super(failure.kind); }
}
const sleep = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));
function describeFailure(failure: MaskCheckFailure | null): string {
  if (!failure) return "";
  if (failure.kind === "http") return `server answered ${failure.status}`;
  if (failure.kind === "timeout") return "request timed out";
  if (failure.kind === "network") return "network unavailable";
  return "unreadable answer";
}

async function fetchMaskState(): Promise<State> {
  let response: Response;
  try {
    response = await fetch("/api/mask-mode/state", { credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS) });
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    throw new CheckFailed({ kind: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" });
  }
  if (!response.ok) throw new CheckFailed({ kind: "http", status: response.status });
  let next: any;
  try { next = await response.json(); } catch { throw new CheckFailed({ kind: "invalid" }); }
  if (!["on", "off"].includes(next?.mode) || typeof next.enabled !== "boolean" ||
      !Number.isSafeInteger(next.revision) || typeof next.canToggle !== "boolean") {
    throw new CheckFailed({ kind: "invalid" });
  }
  return { enabled: next.enabled, mode: next.mode, revision: next.revision, canToggle: next.canToggle };
}

/**
 * Event-driven: checks run at start, on identity change, on cross-tab or
 * server invalidation, and when a long-hidden tab returns. A failed check
 * keeps the last confirmed state (masking stays ON if it was ON) and retries
 * quietly; the warning appears only when masking might be wrong on screen.
 * This state contains no person data and never touches the application query cache.
 */
export function MaskModeProvider({ children }: { children: ReactNode }) {
  const [confirmed, setConfirmed] = useState<State | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [failure, setFailure] = useState<MaskCheckFailure | null>(null);
  const [toggleError, setToggleError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [hint, setHint] = useState<MaskIdentityHint | null>(null);
  const generation = useRef(0);
  const recoveryTimer = useRef<number | null>(null);
  const hintRef = useRef<MaskIdentityHint | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const lastCheckAt = useRef(0);

  const clearRecovery = () => {
    if (recoveryTimer.current != null) window.clearTimeout(recoveryTimer.current);
    recoveryTimer.current = null;
  };

  const check = useCallback(async (recoveryStep = 0): Promise<void> => {
    const token = ++generation.current;
    clearRecovery();
    lastCheckAt.current = Date.now();
    let lastFailure: MaskCheckFailure = { kind: "network" };
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      if (attempt > 0) {
        await sleep(RETRY_DELAYS_MS[attempt - 1]);
        if (token !== generation.current) return;
      }
      try {
        const next = await fetchMaskState();
        if (token !== generation.current) return;
        setConfirmed(next);
        setCheckFailed(false);
        setFailure(null);
        setLoaded(true);
        return;
      } catch (error) {
        if (token !== generation.current) return;
        lastFailure = error instanceof CheckFailed ? error.failure : { kind: "network" };
      }
    }
    console.warn(`[MaskMode] state check failed after ${RETRY_DELAYS_MS.length + 1} attempts: ${describeFailure(lastFailure)}`);
    setFailure(lastFailure);
    setCheckFailed(true);
    setLoaded(true);
    // Signed-out sessions cannot be masked; nothing to recover for them.
    if (hintRef.current?.signedIn === false) return;
    const delay = RECOVERY_DELAYS_MS[Math.min(recoveryStep, RECOVERY_DELAYS_MS.length - 1)];
    recoveryTimer.current = window.setTimeout(() => {
      recoveryTimer.current = null;
      if (token === generation.current) void check(recoveryStep + 1);
    }, delay);
  }, []);
  const refresh = useCallback(() => check(0), [check]);

  useEffect(() => {
    void refresh();
    const gate = window.setTimeout(() => setLoaded(true), STARTUP_GATE_MS);
    channel.current = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL) : null;
    // Broadcast only an invalidation, never preferences/person data. Each tab
    // rereads its own cookie-bound login, so other logins cannot inherit state.
    const sync = () => void refresh();
    channel.current?.addEventListener("message", sync);
    let hiddenAt: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    const returned = () => {
      const now = Date.now();
      const longHidden = hiddenAt != null && now - hiddenAt >= HIDDEN_RECHECK_MS;
      hiddenAt = null;
      if (longHidden && now - lastCheckAt.current >= VISIBLE_RECHECK_THROTTLE_MS) void refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else returned();
    };
    // A page restored from the back/forward cache missed every event meanwhile.
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      generation.current++;
      clearRecovery();
      window.clearTimeout(gate);
      channel.current?.close();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [refresh]);

  const reportIdentity = useCallback((next: MaskIdentityHint) => {
    const previous = hintRef.current;
    hintRef.current = next;
    setHint(current => current && current.key === next.key && current.signedIn === next.signedIn &&
      current.componentEnabled === next.componentEnabled ? current : next);
    if (!next.signedIn) {
      // Masking cannot be on without a login: never leave a stale ON behind.
      setLoaded(true);
      setCheckFailed(false);
      setFailure(null);
      setToggleError("");
      setConfirmed(current => current && (current.mode === "on" || current.canToggle)
        ? { ...current, mode: "off", canToggle: false } : current);
    }
    // Sign-in, sign-out, masquerade start/stop, or a component change seen by auth.
    if (previous && (previous.key !== next.key || previous.componentEnabled !== next.componentEnabled)) {
      void refresh();
    }
  }, [refresh]);

  const invalidate = useCallback(async () => {
    channel.current?.postMessage("changed");
    await refresh();
  }, [refresh]);

  // Display: the last confirmed state wins while unconfirmed. Never confirmed
  // means masked whenever masking could be on for this session.
  const possiblyOn = confirmed ? confirmed.mode === "on"
    : !(hint?.signedIn === false || hint?.componentEnabled === false);
  // Before the first answer, children render masked whenever masking could be
  // on, so nothing personal is ever shown unmasked while the check runs.
  const state: State = confirmed
    ? confirmed
    : { ...INITIAL, mode: possiblyOn ? "on" : "off" };
  const isConfirmed = confirmed != null && !checkFailed;
  // Warn only when the screen may be wrong: masking last confirmed ON, an
  // administrator whose own (or another tab's) toggle may have changed it, or
  // a signed-in session never confirmed while the component is enabled.
  const checkWarning = checkFailed && hint?.signedIn !== false && (
    confirmed ? confirmed.mode === "on" || confirmed.canToggle
      : hint?.signedIn === true && hint.componentEnabled === true);
  const error = toggleError || (checkWarning
    ? `Mask Mode state could not be confirmed (${describeFailure(failure)}). ${state.mode === "on"
      ? "Screen masking remains applied." : "Screen masking is not confirmed."} Retry before recording.`
    : "");

  const toggle = async () => {
    if (busy || !confirmed?.canToggle || checkFailed) return;
    if (!window.confirm(confirmed.mode === "on"
      ? "Turn screen masking OFF? Structured personal fields will be shown normally."
      : "Turn screen masking ON? Only structured personal displays are masked. Notes, files, photographs, messages, templates, raw browser data and downloads remain unchanged. This is not de-identification or a security certification.")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/mask-mode/state", {
        method: "POST", credentials: "same-origin",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: confirmed.mode === "on" ? "off" : "on", revision: confirmed.revision }),
      });
      if (!response.ok) throw new Error();
      setToggleError("");
      await invalidate();
    } catch {
      await refresh();
      setToggleError("Mask Mode change was not confirmed. Check the indicator and retry before recording.");
    } finally { setBusy(false); }
  };
  const retry = async () => {
    setToggleError("");
    await refresh();
  };
  // The application (including sign-in state) keeps mounting underneath; it is
  // already masked while this shows, and the bounded gate timer ends it.
  const checking = !loaded && possiblyOn;
  return <MaskContext.Provider value={{ ...state, confirmed: isConfirmed, error, busy, failure,
    refresh, invalidate, toggle, reportIdentity }}>
    {children}
    {checking && <div role="status" data-testid="mask-mode-checking"
      className="pointer-events-none fixed bottom-2 right-2 z-[1000] rounded border bg-background px-3 py-1 text-xs shadow">
      Checking screen masking preference…
    </div>}
    {error && <div role="alert" className="fixed right-2 top-2 z-[1001] max-w-md rounded border bg-background p-3 text-sm text-destructive shadow">
      {error} <button type="button" className="underline" onClick={() => void retry()}>Retry</button>
    </div>}
    {state.mode === "on" && !checking && <div role="status" data-testid="mask-mode-on-indicator"
      className="pointer-events-none fixed bottom-2 left-2 z-[1000] rounded border bg-background px-3 py-1 text-xs font-bold shadow">
      {isConfirmed ? "Mask Mode ON — screen only" : "Mask Mode ON (unconfirmed) — screen only"}
    </div>}
  </MaskContext.Provider>;
}

export const useMaskMode = () => useContext(MaskContext);

/**
 * Mounted inside the auth provider: reports sign-in, sign-out, masquerade and
 * component state so Mask Mode re-reads on identity change instead of polling.
 */
export function MaskModeAuthSync() {
  const { user, masquerade, authReady, hasComponent } = useAuth();
  const { reportIdentity } = useMaskMode();
  const signedIn = Boolean(user);
  const componentEnabled = hasComponent(MASK_COMPONENT_ID);
  const key = user ? `${user.id}|${masquerade.originalUser?.id ?? ""}` : "";
  useEffect(() => {
    if (!authReady) return;
    reportIdentity({ key, signedIn, componentEnabled });
  }, [authReady, key, signedIn, componentEnabled, reportIdentity]);
  return null;
}

/** Use only at semantic personal-field displays, never matching/filtering or writes. */
export function PersonalText({ children, kind = "name" }: { children: ReactNode; kind?: PersonalField }) {
  const { mode } = useMaskMode();
  if (mode !== "on" || (typeof children !== "string" && typeof children !== "number")) return <>{children}</>;
  return <>{maskPersonal(children, kind)}</>;
}

export function usePersonalDisplay() {
  const { mode } = useMaskMode();
  return (value: string, kind: PersonalField = "name") => mode === "on" ? maskPersonal(value, kind) : value;
}

/** Polymorphic entity labels: only workers are people. Pass fallbacks separately. */
export function useWorkerEntityDisplay() {
  const personal = usePersonalDisplay();
  return (entityType: string, name: string | null | undefined, fallback: string) =>
    name == null ? fallback : (entityType === "worker" ? personal(name) : name);
}

export type PersonalFormatter = (value: any, kind: PersonalField) => any;
export function PersonalValue({ render }: { render: (mask: PersonalFormatter) => ReactNode }) {
  const { mode } = useMaskMode();
  const mask: PersonalFormatter = (value, kind) => mode === "on" &&
    (typeof value === "string" || typeof value === "number") ? maskPersonal(value, kind) : value;
  return <>{render(mask)}</>;
}

export function MaskModeControl() {
  const { enabled, mode, canToggle, busy, toggle, confirmed } = useMaskMode();
  if (!enabled || (!canToggle && mode !== "on")) return null;

  const isOn = mode === "on";
  const label = `${isOn ? "Mask Mode ON — screen only" : "Mask Mode OFF"}${confirmed ? "" : " (not confirmed)"}`;
  // An unconfirmed state cannot be toggled (the revision may be stale); the
  // warning banner offers Retry instead of a silently ignored click.
  const disabled = busy || !canToggle || !confirmed;
  const Icon = isOn ? EyeOff : Eye;
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={`${isOn ? "text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300" : "text-muted-foreground"} ${disabled ? "pointer-events-none" : ""}`}
      data-testid="button-mask-mode"
      aria-label={label}
      aria-pressed={isOn}
      aria-busy={busy || undefined}
      disabled={disabled}
      onClick={() => void toggle()}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </Button>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {disabled
          ? <span role="group" tabIndex={0} aria-label={label} title={label} className="inline-flex">{button}</span>
          : button}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}{busy ? " — updating" : ""}</TooltipContent>
    </Tooltip>
  );
}
