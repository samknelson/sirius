import { eq } from "drizzle-orm";
import type { getClient } from "../../../../server/storage/transaction-context";
import { trustWmb } from "../../shared/schema/trust/benefits-schema";

export async function readRelationBenefitWorkers(relationId: string, client: ReturnType<typeof getClient>) {
  const rows = await client.select({ workerId: trustWmb.workerId }).from(trustWmb)
    .where(eq(trustWmb.sourceRelationId, relationId));
  return rows.map(row => row.workerId);
}
