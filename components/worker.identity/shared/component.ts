import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "worker.identity",
  name: "Worker Identity & Review",
  description: "Worker name aliases, SSN change history, and identity review queue",
  enabledByDefault: false,
  category: "core",
  dependsOnComponents: ["worker.merge", "worker.duplicates"],
};
