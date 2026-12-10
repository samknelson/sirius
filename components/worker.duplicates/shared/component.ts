import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "worker.duplicates",
  name: "Duplicate Worker Detection",
  description: "Candidate match indexing, nightly duplicate scan, possible duplicates queue, and calibration report",
  enabledByDefault: false,
  category: "core",
  dependsOnComponents: ["worker.merge"],
};
