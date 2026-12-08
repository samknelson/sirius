import type { ComponentContributions } from "../../../shared/component-contributions";

export const contributions: ComponentContributions = {
  menu: [
    {
      parent: "workers",
      before: "bargaining-units",
      node: {
        id: "worker-comms-compliance",
        label: "Worker Comms Compliance",
        icon: "ClipboardCheck",
        href: "/workers/comms-compliance",
        testId: "menu-worker-comms-compliance",
        gate: { allOf: [{ policy: "staff" }, { component: "worker.comms_compliance" }] },
      },
    },
  ],
};
