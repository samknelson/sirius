import { registerMenuPlugin } from "../../../../../../server/plugins/menu/registry";
import type { MenuItemDef } from "../../../../../../server/plugins/menu/types";
import {
  buildConfigMenuItem,
  buildDefaultMenuTree,
  buildUsersMenuItem,
} from "../../../../../../server/plugins/menu/plugins/default";

/**
 * The `edls` menu plugin: an EDLS-focused navigation for deployments where
 * daily labor sheets are the primary activity. It promotes the EDLS links
 * (Sheets, Absences, Crew Leads) to top level and keeps the Users and
 * Configuration entries from the default menu. Workers includes the
 * workers list and Assignments submenu. Item gates are identical to the default
 * plugin, so nobody sees a link they couldn't see before.
 */
function buildEdlsMenuTree(): MenuItemDef[] {
  const defaults = buildDefaultMenuTree();
  const pick = (id: string): MenuItemDef | undefined =>
    defaults.find((item) => item.id === id);

  const items: MenuItemDef[] = [];

  const home = pick("home");
  if (home) items.push(home);

  // Personal items stay so worker/employer-portal users keep their links.
  for (const id of ["my-worker", "my-employers", "employer-dispatch", "my-dispatches"]) {
    const item = pick(id);
    if (item) items.push(item);
  }

  // Promote the EDLS links to top level, still gated on the edls component
  // plus each link's own policy gate.
  for (const edlsItem of pick("edls")?.children ?? []) {
    items.push({
      ...edlsItem,
      testId: `nav-${edlsItem.id}`,
      gate: edlsItem.gate
        ? { allOf: [{ component: "edls" }, edlsItem.gate] }
        : { component: "edls" },
    });
  }

  items.push(buildUsersMenuItem());
  items.push(buildConfigMenuItem());

  return items;
}

registerMenuPlugin({
  metadata: {
    id: "edls",
    name: "EDLS",
    requiredComponent: "edls",
    description:
      "EDLS-focused navigation: Sheets, Absences, and Crew Leads at top level, plus Workers, Users, and Configuration.",
  },
  buildTree: buildEdlsMenuTree,
});
