import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "monitor.server",
  name: "Monitor Server",
  description: "Lets an authorized caller read this site's system status over a web service",
  enabledByDefault: false,
  category: "system",
};
