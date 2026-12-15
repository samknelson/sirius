/**
 * Real development PostgreSQL verification, using transaction-local shadow
 * tables and an intentional rollback. Never changes actual variables/sessions.
 */
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";

await import("../../../../server/storage/index");
const { alterHooks } = await import("../../../../shared/alter");
const { getClient, runInTransaction } = await import("../../../../server/storage/transaction-context");
const { createSessionStorage } = await import("../../../../server/storage/system/sessions");
const { createMaskModeStorage } = await import("../../server/storage/mask-mode");
const { register } = await import("../../server/startup");
const { pool } = await import("../../../../server/storage/db");

let enabled = true;
if (!alterHooks.isClosed()) {
  register();
  alterHooks.close({
    isKnown: () => true,
    isEnabled: () => enabled,
    isEnabledSync: (id: string) => id === "system.mask_mode" && enabled,
  });
}

const rolledBack = new Error("intentional test rollback");
let passed = false;
try {
  await runInTransaction(async () => {
    const db = getClient();
    await db.execute(sql`CREATE TEMP TABLE users (LIKE public.users INCLUDING ALL) ON COMMIT DROP`);
    await db.execute(sql`INSERT INTO users (id, email, is_active, session_version) VALUES ('fictional-component-test', 'fictional@example.invalid', true, 0)`);
    await db.execute(sql`CREATE TEMP TABLE sessions (LIKE public.sessions INCLUDING ALL) ON COMMIT DROP`);
    const sessions = createSessionStorage();
    const maskMode = createMaskModeStorage();
    const identity = { passport: { user: { dbUser: { id: "fictional-component-test" } } } };
    const expiry = new Date("2099-01-01T00:00:00Z");

    await sessions.upsertSession("enabled-login", identity, expiry);
    assert.equal((await maskMode.transitionMaskMode("enabled-login", 1, "on"))?.mode, "on");
    const stale = await sessions.getSessionData("enabled-login");

    // Simulate component disable lifecycle hook clearing active sessions
    const cleared = await maskMode.clearActiveMaskSessions();
    assert.equal(cleared, 1);
    assert.equal((await sessions.getSessionData("enabled-login") as any).maskMode.mode, "off");

    // Stale save cannot resurrect ON while enabled
    await sessions.upsertSession("enabled-login", stale, expiry, true);
    assert.equal((await sessions.getSessionData("enabled-login") as any).maskMode.mode, "off");
    assert.equal(await maskMode.transitionMaskMode("enabled-login", 2, "off"), null);
    assert.equal((await maskMode.transitionMaskMode("enabled-login", 3, "on"))?.mode, "on");

    // Disabled session save does not initialize maskMode
    enabled = false;
    await sessions.upsertSession("disabled-login", identity, expiry);
    assert.equal((await sessions.getSessionData("disabled-login") as any).maskMode, undefined);

    passed = true;
    throw rolledBack;
  });
} catch (error) {
  if (error !== rolledBack) throw error;
} finally {
  await pool.end();
}
assert.ok(passed);
console.log("PASS real PostgreSQL Mask Mode CAS, disable session reset, and disabled-component pass-through; all test writes rolled back.");
