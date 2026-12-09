import { defineStorage } from "../../../../server/storage/registry";
import { eq, sql } from "drizzle-orm";
import { getClient } from "../../../../server/storage/transaction-context";
import { cardchecks, cardcheckDefinitions } from "../../shared/schema/cardcheck/schema";

export function createCardcheckTokenStorage() {
  return {
    async getLatestCardcheckForWorker(workerId: string) {
      const [row] = await getClient().select({
        id: cardchecks.id, workerId: cardchecks.workerId, type: cardcheckDefinitions.name,
        status: cardchecks.status, signedDate: cardchecks.signedDate,
      }).from(cardchecks).innerJoin(cardcheckDefinitions,
        eq(cardcheckDefinitions.id, cardchecks.cardcheckDefinitionId))
        .where(eq(cardchecks.workerId, workerId))
        .orderBy(sql`${cardchecks.signedDate} DESC NULLS LAST`).limit(1);
      return row;
    },
  };
}

export const cardcheckTokenStorage = defineStorage({
  name: "cardcheckTokens",
  build: () => createCardcheckTokenStorage(),
});
