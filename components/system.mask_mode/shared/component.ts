import type { ComponentDefinition } from "../../../shared/components";

export const MASK_MODE_COMPONENT_ID = "system.mask_mode";
export const MASK_MODE_PERMISSION = "system.mask_mode";

export const component: ComponentDefinition = {
  id: "system.mask_mode",
  name: "Mask Mode",
  description: "Optional client-side screen-only masking of structured personal fields in the browser. Stored only in the local browser session for users with the Mask Mode permission; the server continues sending normal data unchanged.",
  enabledByDefault: false,
  category: "core",
  disableConfirmation: "Disable Mask Mode? Screen masking will stop on next auth refresh for users with it enabled. Structured personal fields will become visible. Stop recording before continuing.",
  permissions: [
    {
      key: MASK_MODE_PERMISSION,
      description: "Toggle client-side screen-only Mask Mode in the browser",
    },
  ],
};
