import { alterHooks } from "@shared/alter";
import { exemptionSourceReadHook } from "../../trust.benefits.eligibility.exemptions/shared/trust-exemption-source";
import { s1ExemptionSourceSchema, TRUST_EXEMPTION_SOURCE_S1_APPEAL_ELECTION } from "../shared/exemption-source";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { s1MigrationMonitoringHelp } from "./help/system/s1-migration-monitoring";

export function register(): void {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "sitespecific.bao.s1migration.help", component: "sitespecific.bao.s1migration",
    priority: 10, metadata: {}, description: "Offer S1 monitoring guidance only with its component",
    alter: entries => [...entries, s1MigrationMonitoringHelp],
  });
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
