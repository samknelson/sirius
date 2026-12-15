import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "sitespecific.t631.s1migration",
  name: "T631 S1 Migration",
  description: "Teamsters 631 S1 migration utilities, including the destructive database wipe oneoff.",
  enabledByDefault: false,
  category: "site-specific",
  dependsOnComponents: ["sitespecific.t631"],
};
