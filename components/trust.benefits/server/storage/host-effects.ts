import { eq, inArray } from "drizzle-orm";
import { alterHooks } from "@shared/alter";
import { trustWmb } from "../../shared/schema/trust/benefits-schema";
import { recordDeletionEffectsHook, type RecordDeletionContext } from "../../../../server/storage/deletion-effects";
import { employerUpdatedHook } from "../../../../server/storage/employers/update-effects";
import { workerProjectionsChangedHook } from "../../../../server/storage/workers/evidence-changed";
import { readAvailableTrustRelationships } from "../relationship-evidence";
import { deleteCoverageSpansForWorkers, enqueueCoverageSpanInvalidations } from "./trust/coverage-span-invalidation";
import { affectedWorkerBenefitRoleHistoryWorkers, enqueueWorkerBenefitRoleHistoryInvalidations } from "./trust/worker-benefit-role-history-invalidation";

async function prepareBenefitDeletion({ recordType, id, workerIds, client }: Readonly<RecordDeletionContext>) {
  const deleted = new Set(workerIds);
  const affected = new Set<string>();
  if (recordType === "employer") {
    const sources = await client.select({
      workerId: trustWmb.workerId, sourceRelationId: trustWmb.sourceRelationId,
    }).from(trustWmb).where(eq(trustWmb.employerId, id));
    for (const workerId of await affectedWorkerBenefitRoleHistoryWorkers(sources)) affected.add(workerId);
  } else if (workerIds.length) {
    const relations = (await readAvailableTrustRelationships({
      kind: "touching", workerIds, lock: recordType === "contact",
    })) ?? [];
    for (const relation of relations) {
      if (!deleted.has(relation.worker1)) affected.add(relation.worker1);
      if (!deleted.has(relation.worker2)) affected.add(relation.worker2);
    }
    if (relations.length) {
      const sources = await client.select({
        workerId: trustWmb.workerId, sourceRelationId: trustWmb.sourceRelationId,
      }).from(trustWmb).where(inArray(trustWmb.sourceRelationId, relations.map(row => row.id)));
      for (const workerId of await affectedWorkerBenefitRoleHistoryWorkers(sources)) {
        if (!deleted.has(workerId)) affected.add(workerId);
      }
    }
  }
  return async () => {
    await deleteCoverageSpansForWorkers([...workerIds]);
    await enqueueWorkerBenefitRoleHistoryInvalidations([...affected]);
  };
}

export function registerHostBenefitEffects(): void {
  alterHooks.register(recordDeletionEffectsHook, {
    id: "trust-benefits.host-deletion", component: "trust.benefits", priority: 0,
    description: "Preserve benefit evidence invalidations across host FK cascades", metadata: {},
    alter: async (effects, context) => [...effects, await prepareBenefitDeletion(context)],
  });
  alterHooks.register(employerUpdatedHook, {
    id: "trust-benefits.employer-update", component: "trust.benefits", priority: 0,
    description: "Invalidate coverage classifications when employer identity is patched", metadata: {},
    alter: async (count, { employerId, patch, client }) => {
      if (!Object.prototype.hasOwnProperty.call(patch, "siriusId")) return count;
      const affected = await client.selectDistinct({ id: trustWmb.workerId }).from(trustWmb)
        .where(eq(trustWmb.employerId, employerId));
      await enqueueCoverageSpanInvalidations(affected.map(row => row.id), "employer_classification_change");
      return count + 1;
    },
  });
  alterHooks.register(workerProjectionsChangedHook, {
    id: "trust-benefits.worker-projections", component: "trust.benefits", priority: 0,
    description: "Invalidate maintained benefit role history for changed workers", metadata: {},
    alter: async (count, { workerIds }) => {
      await enqueueWorkerBenefitRoleHistoryInvalidations([...workerIds]);
      return count + 1;
    },
  });
}
