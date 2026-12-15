import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { PersonalDisplayContext, type PersonalDisplayContextValue } from "@/privacy/PersonalDisplay";
import { MASK_MODE_COMPONENT_ID, MASK_MODE_PERMISSION } from "../../shared/component";
import { maskPersonal } from "../../shared/mask-mode";

export type MaskModeValue = "on" | "off";

interface MaskModeContextValue {
  enabled: boolean;
  mode: MaskModeValue;
  toggle(): void;
}

const MaskContext = createContext<MaskModeContextValue>({
  enabled: false,
  mode: "off",
  toggle: () => {},
});

const STORAGE_PREFIX = "sirius:mask-mode:";
const BROADCAST_CHANNEL = "sirius-screen-mask";

export function maskModeStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

export function readStoredMaskMode(
  userId: string,
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window !== "undefined" ? window.sessionStorage : undefined,
): MaskModeValue {
  try {
    return storage?.getItem(maskModeStorageKey(userId)) === "on" ? "on" : "off";
  } catch {
    return "off";
  }
}

export function writeStoredMaskMode(
  userId: string,
  mode: MaskModeValue,
  storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined = typeof window !== "undefined" ? window.sessionStorage : undefined,
): void {
  try {
    if (!storage) return;
    const key = maskModeStorageKey(userId);
    if (mode === "on") {
      storage.setItem(key, "on");
    } else {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or privacy-mode restrictions; state still works in memory.
  }
}

export function clearStoredMaskMode(
  userId: string,
  storage: Pick<Storage, "removeItem"> | null | undefined = typeof window !== "undefined" ? window.sessionStorage : undefined,
): void {
  try {
    storage?.removeItem(maskModeStorageKey(userId));
  } catch {
    // Ignore storage restrictions.
  }
}

/**
 * Purely client-side Mask Mode provider. Mounted only when the `system.mask_mode`
 * component is enabled AND the authenticated user holds the `system.mask_mode`
 * permission. Makes zero server requests and stores state in browser sessionStorage
 * scoped to the signed-in user.
 */
function ActiveMaskModeProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [mode, setMode] = useState<MaskModeValue>(() => readStoredMaskMode(userId));
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    setMode(readStoredMaskMode(userId));
  }, [userId]);

  useEffect(() => {
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(BROADCAST_CHANNEL) : null;
    channelRef.current = channel;

    const onChannelMessage = (event: MessageEvent) => {
      const data = event.data as { userId?: unknown; mode?: unknown } | null;
      if (data?.userId === userId && (data.mode === "on" || data.mode === "off")) {
        writeStoredMaskMode(userId, data.mode);
        setMode(data.mode);
      }
    };

    const onSessionEnded = () => {
      clearStoredMaskMode(userId);
      setMode("off");
    };

    channel?.addEventListener("message", onChannelMessage);
    window.addEventListener("auth:session-ended", onSessionEnded);
    return () => {
      channel?.removeEventListener("message", onChannelMessage);
      channel?.close();
      channelRef.current = null;
      window.removeEventListener("auth:session-ended", onSessionEnded);
    };
  }, [userId]);

  const toggle = useCallback(() => {
    const next: MaskModeValue = mode === "on" ? "off" : "on";
    if (!window.confirm(
      next === "off"
        ? "Turn screen masking OFF? Structured personal fields will be shown normally."
        : "Turn screen masking ON? Only structured personal displays are masked. Notes, files, photographs, messages, templates, raw browser data and downloads remain unchanged. This is not de-identification or a security certification.",
    )) {
      return;
    }
    writeStoredMaskMode(userId, next);
    setMode(next);
    channelRef.current?.postMessage({ userId, mode: next });
  }, [mode, userId]);

  const contextValue = useMemo<MaskModeContextValue>(
    () => ({ enabled: true, mode, toggle }),
    [mode, toggle],
  );

  const displayValue = useMemo<PersonalDisplayContextValue>(
    () => ({ provided: true, active: mode === "on", format: maskPersonal }),
    [mode],
  );

  return (
    <MaskContext.Provider value={contextValue}>
      <PersonalDisplayContext.Provider value={displayValue}>
        {children}
        {mode === "on" && (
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
 * Component-first, permission-second gate. When `system.mask_mode` is disabled
 * or the user lacks the `system.mask_mode` permission, passes straight through
 * with zero masking, zero header controls, and zero browser listeners.
 */
export function MaskModeProvider({ children }: { children: ReactNode }) {
  const { user, hasComponent, hasPermission } = useAuth();
  if (!user || !hasComponent(MASK_MODE_COMPONENT_ID) || !hasPermission(MASK_MODE_PERMISSION)) {
    return <>{children}</>;
  }
  return <ActiveMaskModeProvider userId={user.id}>{children}</ActiveMaskModeProvider>;
}

export const useMaskMode = () => useContext(MaskContext);

export function MaskModeControl() {
  const { enabled, mode, toggle } = useMaskMode();
  if (!enabled) return null;

  const isOn = mode === "on";
  const label = isOn ? "Mask Mode ON — screen only" : "Mask Mode OFF";
  const Icon = isOn ? EyeOff : Eye;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={`relative ${isOn ? "text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300" : "text-muted-foreground"}`}
          data-testid="button-mask-mode"
          aria-label={label}
          aria-pressed={isOn}
          onClick={toggle}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <span className="block">{label}</span>
      </TooltipContent>
    </Tooltip>
  );
}
