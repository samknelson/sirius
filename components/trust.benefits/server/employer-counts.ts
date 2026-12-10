import { alterHooks } from "../../../shared/alter";
import { employerCountsHook } from "../../../server/modules/employers/count-extensions";
import { storage } from "../../../server/storage";

export function registerEmployerBenefitCounts(): void {
  alterHooks.register(employerCountsHook, {
    id: "trust.benefits.employer-counts", component: "trust.benefits", priority: 0,
    description: "Add active benefit worker counts for the latest coverage period", metadata: {},
    alter: async (counts) => {
      const benefitCountRows = await storage.trust.wmb.getActiveBenefitWorkerCountsByEmployerLatestPeriod();
      const benefitCounts: Record<string, Record<string, number>> = {};
      for (const row of benefitCountRows) {
        if (!benefitCounts[row.employerId]) benefitCounts[row.employerId] = {};
        benefitCounts[row.employerId][row.benefitId] = row.workerCount;
      }
      return { ...counts, benefitCounts };
    },
  });
}
