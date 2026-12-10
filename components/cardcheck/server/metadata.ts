import { cardchecks, cardcheckDefinitions } from "../shared/schema/cardcheck/schema";
import type { MetadataRecordContext } from "../../../server/storage/entity-metadata-record-tables";

export const metadataContexts: Record<string, MetadataRecordContext> = {
  cardcheck_definitions: {
    component: "cardcheck", table: cardcheckDefinitions,
    label: "Card Check Definitions", hrefTemplate: "/cardcheck-definitions/{id}",
    recordGo: { kind: "permission", id: "staff", componentId: "cardcheck" },
  },
  cardchecks: {
    component: "cardcheck", table: cardchecks,
    label: "Card Checks", hrefTemplate: "/cardchecks/{id}",
    recordGo: { kind: "policy", id: "cardcheck.view", componentId: "cardcheck" },
  },
};
