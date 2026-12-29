import { inArray, sql } from "drizzle-orm";
import { workers, wizards } from "@shared/schema";
import { getClient, runInTransaction } from "../../../../server/storage/transaction-context";
import type { WizardCreateContext, WizardCreateResult } from "../../../../server/plugins/wizards/types";
import type { Pair } from "../../shared/draft";

// The transaction also binds storage.wizards.create to the lock's connection.
export function openPair(
  owner: string,
  pair: Pair,
  storage: WizardCreateContext["storage"],
): Promise<WizardCreateResult> {
  return runInTransaction(async () => {
    const client = getClient();
    const ids = [pair.keepId, pair.removeId].sort();
    const key = JSON.stringify(["worker_merge", owner, ...ids]);
    await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    // Legacy rows may still carry a proposal for a different pair.
    const saved = sql`(${wizards.data}->>'keepId' IS NOT NULL AND ${wizards.data}->>'removeId' IS NOT NULL)`;
    const active = sql`(CASE WHEN ${saved} THEN ${wizards.data} ELSE ${wizards.data}->'proposed' END)`;
    const [existing] = await client
      .select()
      .from(wizards)
      .where(
        sql`
      ${wizards.type} = 'worker_merge' AND ${wizards.status} = 'draft'
      AND ${wizards.data}->>'owner' = ${owner} AND ${wizards.data}->>'receipt' IS NULL
      AND ((${active}->>'keepId' = ${ids[0]} AND ${active}->>'removeId' = ${ids[1]})
        OR (${active}->>'keepId' = ${ids[1]} AND ${active}->>'removeId' = ${ids[0]}))
    `,
      )
      .orderBy(sql`${saved} DESC`, wizards.id)
      .limit(1);
    if (existing) return { wizard: existing };
    const found = await client.select({ id: workers.id }).from(workers).where(inArray(workers.id, ids));
    if (found.length !== 2) return { error: "Select two existing workers.", status: 400 };
    return {
      wizard: await storage.wizards.create({
        type: "worker_merge",
        status: "draft",
        currentStep: "pick",
        data: { owner, revision: 0, choices: {}, proposed: pair },
      }),
    };
  });
}
