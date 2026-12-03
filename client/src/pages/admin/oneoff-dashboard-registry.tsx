import type { ComponentType } from "react";
import { componentBrowserContributions } from "../../generated/component-contributions";

export type OneoffDashboardProps = { configId: string };

/** Read-only dashboards are separate from action-input renderers. */
export const oneoffDashboards: Record<string, ComponentType<OneoffDashboardProps>> = {};
for (const contribution of componentBrowserContributions) {
  for (const [id, dashboard] of Object.entries(contribution.pluginViews?.oneoffDashboards ?? {})) {
    if (oneoffDashboards[id]) throw new Error(`Duplicate oneoff dashboard: ${id}`);
    oneoffDashboards[id] = dashboard;
  }
}
