import type { ComponentContributions } from "../../../shared/component-contributions";
export const contributions: ComponentContributions = { tabs: [
  { entity: "worker", parent: "employment", tab: { id: "tos", label: "Time Off Sick", hrefTemplate: "/workers/{id}/employment/tos", permission: "staff", component: "worker.tos" } },
] };
