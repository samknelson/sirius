import type { ComponentDefinition } from "../../../shared/components";

export const WORKER_COMMS_COMPONENT = "worker.comms_compliance";

export const component: ComponentDefinition = {
  id: "worker.comms_compliance",
  name: "Worker Comms Compliance",
  description: "Track tagged communications for defined worker populations and identify distribution gaps.",
  enabledByDefault: false,
  category: "core",
  optionalReferences: ["bargainingunits", "bulk", "trust.benefits"],
};
