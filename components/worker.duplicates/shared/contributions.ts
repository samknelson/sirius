import type { ComponentContributions } from "../../../shared/component-contributions";

export const contributions: ComponentContributions = {
  menu: [
    {
      parent: "workers",
      node: {
        id: "workers-possible-duplicates",
        label: "Possible Duplicates",
        icon: "Users",
        href: "/workers/possible-duplicates",
        testId: "menu-workers-possible-duplicates",
        gate: { allOf: [{ policy: "staff" }, { component: "worker.duplicates" }] },
      },
    },
  ],
};
