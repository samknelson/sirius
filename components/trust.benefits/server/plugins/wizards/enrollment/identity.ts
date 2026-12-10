import type { Wizard } from "@shared/schema";
import { wizardPluginRegistry } from "../../../../../../server/plugins/wizards/registry";

export function isEnrollmentWizard(type: string): boolean {
  return wizardPluginRegistry.get(type)?.isEnrollment === true;
}

/** Saved identity is never inferred from request data. Old unscoped drafts
 * remain staff-only, even when their saved worker happens to be the viewer. */
export function enrollmentIdentityError(wizard: Wizard): string | undefined {
  if (!isEnrollmentWizard(wizard.type)) return;
  const data = wizard.data as Record<string, any> | null;
  if (!data?.workerId || (wizard.entityId && wizard.entityId !== data.workerId) ||
      (data.launchArguments?.workerId && data.launchArguments.workerId !== data.workerId)) {
    return "Enrollment worker identity does not match its authorized scope";
  }
}

/** The host enforces these declarations without knowing enrollment data fields. */
export const enrollmentRecordAccess = {
  strictRecordAccess: true,
  legacyUnscopedAccess: {
    policy: "staff",
    message: "Legacy enrollment drafts require staff access",
  },
  getRecordIdentityError: enrollmentIdentityError,
  getLegacyCreateScope(data: Wizard["data"] | undefined): string | undefined {
    const args: unknown = data && typeof data === "object" ? Reflect.get(data, "launchArguments") : undefined;
    const workerId = args && typeof args === "object" ? Reflect.get(args, "workerId") : undefined;
    return typeof workerId === "string" ? workerId : undefined;
  },
  recordUpdateRefusal: "Enrollment identity and state are server-owned. Use the enrollment steps to make changes.",
} as const;
