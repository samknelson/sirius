import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveDatabaseUrl } from "../../../../shared/database-url";
import { MIGRATION_SYSTEM_TIME_ZONE } from "../../scripts/s1-migration/lib/timezone-pin";

// The users loader treats every mapped account missing from staging as
// deleted, so everything here runs in a private cluster. Only the table
// definitions are copied from the application database, never its rows.

const execFileAsync = promisify(execFile);
const SCRIPTS_DIR = path.resolve(import.meta.dirname, "../../scripts/s1-migration");
const source = (file: string) => JSON.stringify(path.resolve(process.cwd(), file));

let root: string;
let env: NodeJS.ProcessEnv;
let pool: pg.Pool;
let started = false;

async function runTsx(args: string[], extraEnv: NodeJS.ProcessEnv = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, ["--import", "tsx", ...args], {
      env: { ...env, ...extraEnv }, timeout: 60_000, maxBuffer: 4 * 1024 * 1024,
    });
    return { exitCode: 0, stdout, stderr };
  } catch (err: any) {
    return { exitCode: Number(err.code) || 1, stdout: String(err.stdout), stderr: String(err.stderr) };
  }
}

/** A standalone script process: the script bootstrap is imported first. */
async function runScript(body: string) {
  const res = await runTsx(["-e", `
    import ${JSON.stringify(path.join(SCRIPTS_DIR, "lib/script-bootstrap.ts"))};
    import { storage } from ${source("server/storage/database.ts")};
    import { pool } from ${source("server/storage/db.ts")};
    import { drainStorageSideEffects } from ${source("server/storage/drain-storage-side-effects.ts")};
    import { ensureStagingSchema, ensureRawUserTables } from ${JSON.stringify(path.join(SCRIPTS_DIR, "lib/staging.ts"))};
    import { ensureIdMap, putMapping } from ${JSON.stringify(path.join(SCRIPTS_DIR, "lib/idmap.ts"))};
    async function run() { ${body} }
    run().then(async () => {
      await drainStorageSideEffects();
      await pool.end();
      process.exit(0);
    }).catch((err) => { console.error(err); process.exit(1); });
  `]);
  expect(res.exitCode, `${res.stdout}\n${res.stderr}`).toBe(0);
}

async function runUsersLoader() {
  const resultPath = path.join(root, "result.json");
  rmSync(resultPath, { force: true });
  const res = await runTsx([path.join(SCRIPTS_DIR, "load-users.ts")], { S1_RESULT_JSON_PATH: resultPath });
  expect(res.exitCode, `${res.stdout}\n${res.stderr}`).toBe(0);
  return JSON.parse(readFileSync(resultPath, "utf8"));
}

const rows = async (text: string) => (await pool.query(text)).rows;

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), "s1-users-pg-"));
  execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" });
  execFileSync("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/log`, "-o",
    `-k ${root} -h '' -c timezone=${MIGRATION_SYSTEM_TIME_ZONE}`, "-w", "start"], { stdio: "ignore" });
  started = true;
  const schema = execFileSync("pg_dump",
    ["--schema-only", "--schema=public", "--no-owner", "--no-privileges", resolveDatabaseUrl().url],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  execFileSync("psql", ["-h", root, "-U", "postgres", "-d", "postgres", "-q", "-v", "ON_ERROR_STOP=1"],
    { input: `DROP SCHEMA public;\n${schema}`, stdio: ["pipe", "ignore", "pipe"] });
  pool = new pg.Pool({ host: root, user: "postgres", database: "postgres" });
  env = {
    ...process.env,
    DATABASE_URL: `postgresql://postgres@localhost/postgres?host=${encodeURIComponent(root)}&sslmode=disable`,
    DATABASE_DRIVER: "pg",
    TZ: MIGRATION_SYSTEM_TIME_ZONE,
  };
  delete env.EXTERNAL_DATABASE_URL;
}, 90_000);

afterAll(async () => {
  await pool?.end();
  if (started) execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("S1 user deactivation in a script process", () => {
  it("deactivates and revokes, syncing the contact only on identity changes", async () => {
    await runScript(`
      const assert = (await import("node:assert/strict")).default;
      const user = await storage.users.createUser({ email: "pat@example.invalid", firstName: "U101", lastName: "Lee" });
      const contact = await storage.contacts.getContactByEmail(user.email);
      await storage.contacts.updateNameComponents(contact.id, { given: "Pat", middle: "M", family: "Lee" });
      await storage.sessions.upsertSession("live",
        { cookie: {}, passport: { user: { dbUser: { id: user.id, sessionVersion: 0 } } } },
        new Date(Date.now() + 3600000));
      const live = async () => (await pool.query("SELECT sid FROM sessions WHERE sid = 'live'")).rowCount;
      assert.equal(await live(), 1);

      const updated = await storage.users.updateUser(user.id, { isActive: false });
      assert.equal(updated.isActive, false);
      assert.equal(updated.sessionVersion, user.sessionVersion + 1);
      assert.equal(await live(), 0);
      const kept = await storage.contacts.getContact(contact.id);
      assert.deepEqual([kept.given, kept.middle, kept.family], ["Pat", "M", "Lee"]);

      await pool.query("INSERT INTO users (id, email) VALUES ('bare', 'bare@example.invalid')");
      await storage.users.updateUser("bare", { isActive: false });
      assert.ok(!(await storage.contacts.getContactByEmail("bare@example.invalid")));

      await storage.users.updateUser(user.id, { firstName: "Patricia" });
      assert.equal((await storage.contacts.getContact(contact.id)).given, "Patricia");
      await storage.users.updateUser(user.id, { email: "patricia@example.invalid" });
      assert.equal((await storage.contacts.getContact(contact.id)).email, "patricia@example.invalid");
    `);
  }, 90_000);

  it("the users loader deactivates blocked and deleted accounts once, removing migration links", async () => {
    await runScript(`
      await ensureStagingSchema();
      await ensureRawUserTables();
      await ensureIdMap();
      const role = await storage.users.createRole({ name: "worker" });
      for (const [uid, key] of [[101, "blocked"], [102, "deleted"]]) {
        const user = await storage.users.createUser({
          email: key + "@example.invalid", firstName: key,
          data: { migratedWorkerId: "worker-" + uid, workerLinkSource: "s1-user-migration" },
        });
        await storage.users.assignRoleToUser({ userId: user.id, roleId: role.id });
        await storage.authIdentities.create({
          userId: user.id, providerType: "okta", externalId: key,
          metadata: { source: "s1-user-migration", workerId: "worker-" + uid },
        });
        await putMapping("user", uid, user.id, { stub: false, loader: "test" });
      }
      await pool.query("INSERT INTO s1_staging.raw_users (uid, mail, status) VALUES (101, 'blocked@example.invalid', 0)");
    `);
    const state = () => rows(`
      SELECT u.email, u.is_active, u.session_version, u.data, a.metadata,
             (SELECT count(*)::int FROM user_roles r WHERE r.user_id = u.id) AS roles
        FROM users u JOIN auth_identities a ON a.user_id = u.id ORDER BY u.email
    `);

    const first = await runUsersLoader();
    expect(first.summary).toMatchObject({ deactivated: 2, rejected: 0 });
    expect(first.verify).toMatchObject({ status: "pass", failures: 0 });
    const after = await state();
    expect(after).toHaveLength(2);
    for (const row of after) {
      expect(row).toMatchObject({ is_active: false, session_version: 1, roles: 0 });
      expect(row.data ?? {}).not.toHaveProperty("migratedWorkerId");
      expect(row.metadata).not.toHaveProperty("workerId");
    }

    const second = await runUsersLoader();
    expect(second.summary).toMatchObject({ deactivated: 0, updated: 0, created: 0, rejected: 0 });
    expect(await state()).toEqual(after);
  }, 150_000);
});
