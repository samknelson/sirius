import type { User } from "@shared/schema";

/**
 * The account a session's authority is judged against.
 *
 * Read OUTSIDE any open transaction on purpose: authority is a question about
 * committed state, and an account deactivated-then-rolled-back inside the
 * caller's transaction must not decide whether this request is allowed.
 *
 * Restoration, Passport and the policy helpers all ask for the same account
 * within one request; the storage read cache collapses that into one query
 * for the lifetime of the request's scope, and no longer.
 */
export async function getCurrentAccount(id: string): Promise<User | undefined> {
  const { runOutsideTransaction } = await import("../storage/transaction-context");
  return runOutsideTransaction(async () => {
    const { storage } = await import("../storage");
    return storage.users.getUser(id);
  });
}

/** A legacy session predates revocation and therefore belongs to generation 0. */
export function accountVersion(value: unknown): number {
  return value === undefined ? 0 : Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : -1;
}

export async function sessionProviderType(sessionUser?: any) {
  if (sessionUser?.providerType) return sessionUser.providerType;
  const { providerRegistry } = await import("./index");
  return providerRegistry.getDefault()?.type ?? "replit";
}

export async function currentSessionOwner(sessionUser: any): Promise<User | null> {
  if (!sessionUser) return null;
  let id = sessionUser.dbUser?.id;
  if (!id && sessionUser.claims?.sub) {
    const { storage } = await import("../storage");
    const provider = await sessionProviderType(sessionUser);
    const identity = await storage.authIdentities.getByProviderAndExternalId(provider, sessionUser.claims.sub);
    id = identity?.userId;
  }
  if (!id) return null;
  const user = await getCurrentAccount(id);
  if (!user?.isActive || user.sessionVersion !== accountVersion(sessionUser.dbUser?.sessionVersion)) return null;
  return user;
}

/** Check BOTH owner and effective actor. A valid session alone is not authority. */
export async function currentSessionAccounts(sess: any): Promise<{ owner: User; target: User } | null> {
  const owner = await currentSessionOwner(sess?.passport?.user);
  if (!owner) return null;
  if (!sess.masqueradeUserId) return { owner, target: owner };
  const target = await getCurrentAccount(sess.masqueradeUserId);
  if (!target?.isActive || target.sessionVersion !== accountVersion(sess.masqueradeSessionVersion)) return null;
  return { owner, target };
}
