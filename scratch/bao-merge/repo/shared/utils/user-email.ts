import { getDatabaseError } from "./database-error";

/** Trim for storage/display; the database folds case for identity comparisons. */
export function normalizeUserEmail(email: string): string {
  return email.trim();
}

export function isUserEmailConflict(error: unknown): boolean {
  const e = getDatabaseError(error);
  return e?.code === "23505"
    && ["users_email_unique", "users_email_normalized_unique"].includes(e.constraint || "");
}

/** No arbitrary winner may be used for login, linking, or role assignment. */
export class AmbiguousUserEmailError extends Error {
  constructor(public readonly accountIds: string[]) {
    super(`Ambiguous login email: resolve user account IDs ${accountIds.join(", ")} before retrying. No account was selected.`);
    this.name = "AmbiguousUserEmailError";
  }
}
