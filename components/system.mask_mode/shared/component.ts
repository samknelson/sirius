import type { ComponentDefinition } from "../../../shared/components";

export const MASK_MODE_COMPONENT_ID = "system.mask_mode";
export const MASK_MODE_PERMISSION = "system.mask_mode";

export const component: ComponentDefinition = {
  id: "system.mask_mode",
  name: "Mask Mode",
  description: "Optional screen-only masking of structured personal fields in the normal application. Controlled per login by users with the Mask Mode permission; no records or permissions change. Raw responses, downloads and unstructured content remain visible. Disabling ends screen masking, not sessions.",
  enabledByDefault: false,
  category: "core",
  disableConfirmation: "Disable Mask Mode? Screen masking will end for all logins using it. Structured personal fields will become visible. Stop recording before continuing. Sessions and stored records are unchanged.",
  permissions: [
    {
      key: MASK_MODE_PERMISSION,
      description: "Toggle screen-only Mask Mode for own login session",
    },
  ],
};
