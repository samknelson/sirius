import type { ComponentDefinition } from "../../../shared/components";
import { WORKER_MERGE_PERMISSION } from "./worker-merge";

export const component: ComponentDefinition = {
  id: "worker.merge",
  name: "Worker Merge",
  description: "Merge duplicate worker records safely across related tables",
  enabledByDefault: false,
  category: "core",
  permissions: [
    { key: WORKER_MERGE_PERMISSION, description: "Merge duplicate worker records" },
  ],
};
