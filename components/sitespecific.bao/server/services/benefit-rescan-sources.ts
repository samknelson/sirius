import { alterHooks } from "@shared/alter";
import { wmbAutoRescanSourcesHook } from "../../../trust.benefits.scan/server/services/wmb-auto-rescan-sources";

export function registerBenefitsRescanSources(): void {
  alterHooks.registerSync(wmbAutoRescanSourcesHook, {
    id: "sitespecific.bao.wmb-auto-rescan.sources",
    component: "sitespecific.bao", priority: 10, metadata: {},
    description: "Retain COBRA-case and employer-industry automatic rescan source identities",
    alter: sources => ({
      perWorker: [...sources.perWorker, "cobra_case_saved"],
      bulk: [...sources.bulk, "auto_industry_bulk"],
    }),
  });
}
