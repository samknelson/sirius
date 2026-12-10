import { alterHooks } from "@shared/alter";
import { exemptionSourceReadHook } from "../../trust.benefits.eligibility.exemptions/shared/trust-exemption-source";
import { baoExemptionSourceSchema } from "../shared/exemption-source";

export function registerExemptionSources(): void {
  alterHooks.registerSync(exemptionSourceReadHook, {
    id: "sitespecific.bao.exemption-source", component: "sitespecific.bao",
    priority: 10, metadata: {},
    description: "Project validated BAO upload and Benefit Appeal exemption sources",
    alter(value, { rawSource }) {
      const kind = rawSource && typeof rawSource === "object" ? (rawSource as { kind?: unknown }).kind : undefined;
      if (kind !== "bao_exemptions" && kind !== "bao_appeal") return value;
      const source = baoExemptionSourceSchema.parse(rawSource);
      return { source, sourceLabel: kind === "bao_exemptions" ? "BAO Exemptions" : "Benefit Appeal" };
    },
  });
}
