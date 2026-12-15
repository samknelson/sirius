import { alterHooks } from "../../../shared/alter";
import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { requireComponent } from "../../../server/modules/components";
import { systemHelpEntriesHook } from "../../../server/help/system/index";
import { sessionSavePayloadHook } from "../../../server/storage/system/sessions";
import { getStorage } from "../../../server/storage/registry";
import { MASK_MODE_COMPONENT_ID, MASK_MODE_PERMISSION } from "../shared/component";
import { preserveMaskState } from "../shared/mask-mode";
import { maskModeHelp } from "./help/mask-mode";
import { maskModeStorage } from "./storage/mask-mode";
import { registerMaskModeRoutes } from "./routes";

export function register(): void {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "system.mask_mode.help",
    component: MASK_MODE_COMPONENT_ID,
    description: "Contribute built-in Mask Mode help guidance",
    priority: 100,
    metadata: {},
    alter: (entries) => [...entries, maskModeHelp],
  });

  alterHooks.registerSync(sessionSavePayloadHook, {
    id: "system.mask_mode.session-save",
    component: MASK_MODE_COMPONENT_ID,
    description: "Preserve or initialize Mask Mode preference during ordinary session saves",
    priority: 100,
    metadata: {},
    alter: (payload, context) => {
      if (context.created) {
        const cleaned = preserveMaskState(payload, {});
        return context.newUserId
          ? { ...cleaned, maskMode: { version: 1, mode: "off", revision: 1 } }
          : cleaned;
      }
      return preserveMaskState(payload, context.previousSession);
    },
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (
  app,
  requireAuth,
  requirePermission,
) => {
  const store = getStorage(maskModeStorage);
  registerMaskModeRoutes(app, {
    requireComponent: requireComponent(MASK_MODE_COMPONENT_ID),
    requireAuth,
    requirePermission: requirePermission(MASK_MODE_PERMISSION),
    transition: (sid, expectedRevision, mode) => store.transitionMaskMode(sid, expectedRevision, mode),
  });
};

export const onDisable: NonNullable<ComponentStartup["onDisable"]> = async (componentId) => {
  if (componentId !== MASK_MODE_COMPONENT_ID) return;
  await getStorage(maskModeStorage).clearActiveMaskSessions();
};
