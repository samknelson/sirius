import { lazy } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { MASK_MODE_COMPONENT_ID } from "../../shared/component";

export const contributions: ComponentBrowserContributions = {
  slots: [
    {
      slot: "app.presentation",
      component: MASK_MODE_COMPONENT_ID,
      section: lazy(() => import("./MaskMode").then(m => ({ default: m.MaskModeProvider }))),
    },
    {
      slot: "header.actions",
      component: MASK_MODE_COMPONENT_ID,
      order: 10,
      section: lazy(() => import("./MaskMode").then(m => ({ default: m.MaskModeControl }))),
    },
  ],
};
