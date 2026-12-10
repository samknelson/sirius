import type { ComponentContributions } from "../../../shared/component-contributions";

export const contributions: ComponentContributions = {
  menu: [
    {
      parent: "workers",
      node: {
        id: "workers-identity-review",
        label: "Worker Identity Review",
        icon: "UserCheck",
        href: "/workers/identity-review",
        active: { type: "prefix", value: "/workers/identity-review" },
        testId: "menu-workers-identity-review",
        gate: { allOf: [{ policy: "staff" }, { component: "worker.identity" }] },
        badge: "workerIdentityReviewOpen",
      },
    },
    {
      parent: "workers",
      node: {
        id: "workers-ssn-changes",
        label: "Recent SSN Changes",
        icon: "History",
        href: "/workers/ssn-changes",
        testId: "menu-workers-ssn-changes",
        gate: { allOf: [{ policy: "staff" }, { component: "worker.identity" }] },
      },
    },
  ],
};
