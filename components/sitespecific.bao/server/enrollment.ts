import { alterHooks } from "@shared/alter";
import { enrollmentWorkerRefusalHook } from "../../../server/plugins/wizards/enrollment/worker-refusal";

export function registerEnrollment(): void {
  alterHooks.register(enrollmentWorkerRefusalHook, {
    id: "sitespecific.bao.enrollment.cobra-refusal",
    component: "sitespecific.bao", priority: 10, metadata: {},
    description: "Refuse regular enrollment alongside an active COBRA case",
    async alter(refusal, { storage, workerId }) {
      if (refusal) return refusal;
      try {
        return await storage.baoCobraCases.hasActiveCaseForCoveredPerson(workerId)
          ? "This worker has an active COBRA case, so regular enrollment is not available. Close the COBRA case first."
          : null;
      } catch (error) {
        if (error instanceof Error && error.message === "COMPONENT_TABLE_NOT_FOUND") return null;
        throw error;
      }
    },
  });
}
