import { alterHooks } from "@shared/alter";
import type { storage as Storage } from "../../../storage";

export const enrollmentWorkerRefusalHook = alterHooks.declare<string | null, { storage: typeof Storage; workerId: string }>({
  id: "enrollment.worker-refusal",
  description: "Refuse regular enrollment for a worker",
  semantics: "Enabled components may add a refusal after ordinary worker authorization, never remove a prior refusal or grant record access.",
});

export function getEnrollmentWorkerRefusal(storage: typeof Storage, workerId: string): Promise<string | null> {
  return alterHooks.run(enrollmentWorkerRefusalHook, null, { storage, workerId });
}
