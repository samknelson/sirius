import { alterHooks } from "@shared/alter";
import { exemptionSourceReadHook } from "@shared/trust-exemption-source";
import { s1ExemptionSourceSchema, TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION } from "../shared/exemption-source";

export function register(): void {
  alterHooks.registerSync(exemptionSourceReadHook, {
    id: "sitespecific.bao.s1migration.exemption-source", component: "sitespecific.bao.s1migration",
    priority: 10, metadata: {},
    description: "Project validated S1 appeal-election exemption provenance",
    alter(value, { rawSource }) {
      const kind = rawSource && typeof rawSource === "object" ? (rawSource as { kind?: unknown }).kind : undefined;
      if (kind !== TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION) return value;
      return { source: s1ExemptionSourceSchema.parse(rawSource), sourceLabel: "S1 Appeal Election" };
    },
  });
}
