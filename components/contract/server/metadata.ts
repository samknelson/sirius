import { contracts, contractArticles, contractSections } from "../shared/schema/contract/schema";
import type { MetadataRecordContext } from "../../../server/storage/entity-metadata-record-tables";

export const metadataContexts: Record<string, MetadataRecordContext> = {
  contracts: {
    component: "contract", table: contracts, label: "Contracts", hrefTemplate: "/contract/{id}",
    recordGo: { kind: "policy", id: "staff", componentId: "contract" },
  },
  contract_articles: {
    component: "contract", table: contractArticles, label: "Contract Articles", hrefTemplate: null,
  },
  contract_sections: {
    component: "contract", table: contractSections, label: "Contract Sections", hrefTemplate: null,
  },
};
