/**
 * Rerunnable NON-PRODUCTION fixtures for the duplicate-workers v2 walkthrough
 * (spec section 8). Creates, at one test employer, the workers already on
 * file and the upload file that covers every scenario, plus one worker at a
 * second test employer for the cross-employer Strong match.
 *
 * Ownership is explicit: the seed records the employers and workers it
 * creates in the variables row FIXTURE_REGISTRY_VARIABLE. A rerun deletes only
 * those records plus workers a walkthrough upload provably created (see
 * uploadCreatedWorkers), and refuses (deleting nothing) if a fixture-named
 * employer or a worker at a fixture employer is not provably fixture-owned.
 * Before creating anything it refuses if any existing worker already holds
 * a fixture SSN or tax ID. Fixture login users are kept and re-linked.
 *
 * Run (development):
 *   ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 npx tsx scripts/oneoffs/seed-duplicate-workers-walkthrough.ts
 * Run (staging, from a shell whose database settings point at staging):
 *   ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 DUPLICATE_WORKERS_WALKTHROUGH_TARGET=staging \
 *     DUPLICATE_WORKERS_WALKTHROUGH_DB_HOST=<staging db host> \
 *     npx tsx scripts/oneoffs/seed-duplicate-workers-walkthrough.ts
 *
 * Refusals: the script never writes unless ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1.
 * All database checks use the EFFECTIVE target from the shared resolver
 * (EXTERNAL_DATABASE_URL wins over DATABASE_URL), i.e. where writes go.
 * In development it requires NODE_ENV unset or development and a local database host.
 * On staging it requires DUPLICATE_WORKERS_WALKTHROUGH_TARGET=staging, a
 * PUBLIC_URL whose host names staging ("stg" or "staging"), and
 * DUPLICATE_WORKERS_WALKTHROUGH_DB_HOST equal to the effective database host.
 * It always refuses inside a Replit deployment and when the database host,
 * database name or PUBLIC_URL names production (prd/prod/production).
 *
 * Fixture identities are fictional (SSNs in the 199-xx range, ITIN 912-70-…).
 */
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { storage } from "../../server/storage";
import { getClient } from "../../server/storage/transaction-context";
import { getEnvironmentVariable, registerEnvironmentVariables } from "../../server/config/env-registry";
import { resolveDatabaseUrlOptional } from "../../shared/database-url";

registerEnvironmentVariables([
  { name: "ALLOW_DUPLICATE_WORKERS_WALKTHROUGH", description: "Explicit opt-in to write the duplicate-workers walkthrough fixtures (never production).", secret: false, category: "core" },
  { name: "DUPLICATE_WORKERS_WALKTHROUGH_DB_HOST", description: "Staging only: the exact database host approved for the duplicate-workers walkthrough fixtures; the effective write target must match it.", secret: false, category: "core" },
  { name: "DUPLICATE_WORKERS_WALKTHROUGH_TARGET", description: "Set to 'staging' to allow the duplicate-workers walkthrough fixtures on the staging deployment.", secret: false, category: "core" },
]);

export const WALKTHROUGH = {
  employerName: "DUP WALKTHROUGH EMPLOYER",
  otherEmployerName: "DUP WALKTHROUGH OTHER EMPLOYER",
  staffEmail: "dupwalk-staff@example.invalid",
  employerEmail: "dupwalk-employer@example.invalid",
  staffRoleName: "Duplicate walkthrough staff",
  staffPermissions: ["staff", "worker", "employer", "worker.merge"],
  workYear: 2026,
  workMonth: 11,
  priorMonth: 10,
  rate: "6.0000",
  csvPath: "scripts/oneoffs/fixtures/duplicate-workers-walkthrough.csv",
} as const;

type OnFile = { key: string; given: string; family: string; ssn: string; dob: string; other?: boolean };

/** Workers already on file before the upload. */
export const ON_FILE: OnFile[] = [
  { key: "A", given: "Mitchell", family: "McTester", ssn: "199111112", dob: "1980-01-15" },
  { key: "A_REVERSED", given: "Rita", family: "Reversal", ssn: "199112224", dob: "1982-03-03" },
  { key: "B_DOC", given: "Bonnie", family: "Changed", ssn: "199113331", dob: "1979-05-05" },
  { key: "B_NODOC", given: "Bernard", family: "Nodoc", ssn: "199155552", dob: "1981-06-21" },
  { key: "C_ZEROS", given: "Zelda", family: "Zeros", ssn: "199177771", dob: "1990-07-07" },
  { key: "D_SWAP", given: "Michael", family: "Alvarez", ssn: "199188881", dob: "1975-08-08" },
  { key: "D_SUBSET", given: "Maricruz", family: "Hernandez Murillo", ssn: "199199991", dob: "1985-09-09" },
  { key: "D_DIFFERENT", given: "Dana", family: "Different", ssn: "199211111", dob: "1970-01-01" },
  { key: "EXACT", given: "Edna", family: "Exact", ssn: "199244441", dob: "1983-04-04" },
  { key: "OTHER_EMPLOYER", given: "Oscar", family: "Otherplace", ssn: "199222221", dob: "1988-02-02", other: true },
];

/** The upload file, one row per case (100 Active hours each). */
export const UPLOAD_ROWS: Array<{ case: string; ssn: string; first: string; last: string; dob: string; expect: string }> = [
  { case: "Scenario A", ssn: "199-11-1113", first: "Mitchell", last: "McTester", dob: "1/15/80", expect: "On file as 199-11-1112, same name and DOB: apparent keying error." },
  { case: "Scenario A reversed", ssn: "199-11-2223", first: "Rita", last: "Reversal", dob: "3/3/82", expect: "On file as 199-11-2224 (the typo); staff confirm the reported SSN is right." },
  { case: "Scenario B with a document", ssn: "199-14-4441", first: "Bonnie", last: "Changed", dob: "5/5/79", expect: "Genuinely new SSN; staff choose 'SSN changed' and attach the SSN document." },
  { case: "Scenario B without a document", ssn: "199-16-6662", first: "Bernard", last: "Nodoc", dob: "6/21/81", expect: "Genuinely new SSN; staff choose 'SSN changed' with no document." },
  { case: "Scenario C: ITIN", ssn: "912-70-1234", first: "Isabel", last: "Itin", dob: "12/12/92", expect: "ITIN, nobody on file: new worker with no actual SSN." },
  { case: "Scenario C: all zeros, name/DOB match", ssn: "000-00-0000", first: "Zelda", last: "Zeros", dob: "7/7/90", expect: "Placeholder SSN; attaches by name and DOB." },
  { case: "Scenario C: invalid, no match", ssn: "000-11-2222", first: "Nolan", last: "Nomatch", dob: "3/13/93", expect: "Invalid SSN, nobody on file." },
  { case: "Scenario D: Alvarez Michael", ssn: "199-18-8881", first: "Alvarez", last: "Michael", dob: "8/8/75", expect: "Same SSN, first and last name swapped." },
  { case: "Scenario D: Maricruz Murillo", ssn: "199-19-9991", first: "Maricruz", last: "Murillo", dob: "9/9/85", expect: "Same SSN, shorter form of 'Maricruz Hernandez Murillo'." },
  { case: "Scenario D: different name and DOB", ssn: "199-21-1111", first: "Pat", last: "Other", dob: "6/6/95", expect: "Same SSN as Dana Different, different name and DOB." },
  { case: "Strong match at another employer", ssn: "199-23-3331", first: "Oscar", last: "Otherplace", dob: "2/2/88", expect: "Same name and DOB as a worker reported only by the other employer." },
  { case: "Control: exact match", ssn: "199-24-4441", first: "Edna", last: "Exact", dob: "4/4/83", expect: "Exact match; not flagged." },
];

export const HOURS_PER_ROW = 100;
const PRIOR_HOURS = 120;
const LOCAL_DB_HOSTS = new Set(["helium", "localhost", "127.0.0.1", "::1"]);
const PRODUCTION_WORD = /(^|[^a-z])(prd|prod|production)([^a-z]|$)/i;
/** Variables row recording exactly which employers and workers this seed created. */
export const FIXTURE_REGISTRY_VARIABLE = "duplicateWorkersWalkthrough.fixtures";

export class Refusal extends Error {}

/** The database the storage pool will actually write to (shared resolver: EXTERNAL_DATABASE_URL wins). */
export function effectiveDatabaseTarget(env?: Record<string, string | undefined>): { host: string; database: string; source: string } {
  const resolved = env ? resolveDatabaseUrlOptional(env) : resolveDatabaseUrlOptional();
  if (!resolved) throw new Refusal("Refusing: no database URL is configured.");
  try {
    const u = new URL(resolved.url);
    return { host: u.hostname.toLowerCase(), database: decodeURIComponent(u.pathname.replace(/^\//, "")).toLowerCase(), source: resolved.source };
  } catch {
    throw new Refusal(`Refusing: the ${resolved.source} connection string cannot be parsed, so its target cannot be checked.`);
  }
}

/**
 * Throws unless this is an approved non-production target. Every check is
 * made against the database the writes will reach (the shared resolver), not
 * against one particular variable. `env` is injectable for one-time checks.
 */
export function assertWalkthroughEnvironment(env?: Record<string, string | undefined>): "development" | "staging" {
  const read = (name: string) => (env ? env[name] : getEnvironmentVariable(name));
  if (read("ALLOW_DUPLICATE_WORKERS_WALKTHROUGH") !== "1") {
    throw new Refusal("Set ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 to write walkthrough fixtures (never on production).");
  }
  if (read("REPLIT_DEPLOYMENT")) {
    throw new Refusal("Refusing inside a Replit deployment.");
  }
  const target = read("DUPLICATE_WORKERS_WALKTHROUGH_TARGET") ?? "development";
  const db = effectiveDatabaseTarget(env);
  if (PRODUCTION_WORD.test(db.host) || PRODUCTION_WORD.test(db.database)) {
    throw new Refusal(`Refusing: the target database (${db.host}/${db.database}, from ${db.source}) names production.`);
  }
  const publicHost = (() => {
    try { return new URL(read("PUBLIC_URL") ?? "").hostname.toLowerCase(); } catch { return ""; }
  })();
  if (PRODUCTION_WORD.test(publicHost)) {
    throw new Refusal(`Refusing: PUBLIC_URL (${publicHost}) names production.`);
  }
  if (target === "staging") {
    if (!/(stg|staging)/.test(publicHost)) {
      throw new Refusal("Refusing: DUPLICATE_WORKERS_WALKTHROUGH_TARGET=staging but PUBLIC_URL does not name a staging host.");
    }
    // The operator must name the exact database host they approved; the
    // effective target (after EXTERNAL_DATABASE_URL precedence) must be it.
    const approved = (read("DUPLICATE_WORKERS_WALKTHROUGH_DB_HOST") ?? "").trim().toLowerCase();
    if (!approved) {
      throw new Refusal("Refusing: on staging set DUPLICATE_WORKERS_WALKTHROUGH_DB_HOST to the staging database host you approved.");
    }
    if (approved !== db.host) {
      throw new Refusal(`Refusing: writes would go to ${db.host} (from ${db.source}), not the approved staging host ${approved}.`);
    }
    return "staging";
  }
  if (target !== "development") throw new Refusal(`Unknown DUPLICATE_WORKERS_WALKTHROUGH_TARGET "${target}" (use development or staging).`);
  const nodeEnv = read("NODE_ENV");
  if (nodeEnv && nodeEnv !== "development") {
    throw new Refusal(`Refusing: development target requires NODE_ENV unset or development (got ${nodeEnv}).`);
  }
  if (!LOCAL_DB_HOSTS.has(db.host)) {
    throw new Refusal(`Refusing: development target requires the local development database, but writes would go to ${db.host} (from ${db.source}).`);
  }
  return "development";
}

async function rows<T = any>(query: ReturnType<typeof sql>): Promise<T[]> {
  return ((await getClient().execute(query)).rows ?? []) as T[];
}

const inList = (ids: string[]) => sql.join(ids.map((id) => sql`${id}`), sql`, `);

type FixtureRegistry = { employerIds: string[]; workerIds: string[] };

async function readRegistry(): Promise<{ id: string | null; value: FixtureRegistry }> {
  const row = await storage.variables.getByName(FIXTURE_REGISTRY_VARIABLE);
  const v = (row?.value ?? {}) as Partial<FixtureRegistry>;
  return { id: row?.id ?? null, value: { employerIds: v.employerIds ?? [], workerIds: v.workerIds ?? [] } };
}

async function writeRegistry(value: FixtureRegistry): Promise<void> {
  const { id } = await readRegistry();
  if (id) await storage.variables.update(id, { value } as any);
  else await storage.variables.create({ name: FIXTURE_REGISTRY_VARIABLE, value } as any);
}

/** Every identifier the fixtures or the upload file can put on a worker (digits only). */
export function fixtureIdentifiers(): Set<string> {
  return new Set([...ON_FILE.map((w) => w.ssn), ...UPLOAD_ROWS.map((r) => r.ssn.replace(/\D/g, ""))]);
}

const fixtureNames = () => new Set([
  ...ON_FILE.map((w) => `${w.given} ${w.family}`.toLowerCase()),
  ...UPLOAD_ROWS.map((r) => `${r.first} ${r.last}`.toLowerCase()),
]);

/**
 * Workers a walkthrough upload created (not in the registry). A worker counts
 * as fixture-owned only when ALL of these hold; any other worker touching a
 * fixture employer makes the cleanup refuse instead of deleting it:
 *   - every hours row it has is at a registered fixture employer;
 *   - every identifier it carries (SSN and alternate IDs) is a fixture identifier;
 *   - its name is a fixture name;
 *   - it has no ledger entries.
 */
async function uploadCreatedWorkers(reg: FixtureRegistry): Promise<{ owned: string[]; foreign: string[] }> {
  if (!reg.employerIds.length) return { owned: [], foreign: [] };
  const known = new Set(reg.workerIds);
  const candidates = await rows<{ id: string; given: string | null; family: string | null; ssn: string | null; other_hours: number; ledger: number; ids: string[] | null }>(sql`
    SELECT w.id, c.given, c.family, w.ssn,
      (SELECT COUNT(*)::int FROM worker_hours h WHERE h.worker_id = w.id AND h.employer_id NOT IN (${inList(reg.employerIds)})) AS other_hours,
      (SELECT COUNT(*)::int FROM ledger_ea ea WHERE ea.entity_id = w.id) AS ledger,
      (SELECT array_agg(regexp_replace(wi.value, '[^0-9]', '', 'g')) FROM worker_ids wi WHERE wi.worker_id = w.id) AS ids
    FROM workers w JOIN contacts c ON c.id = w.contact_id
    WHERE w.id IN (SELECT worker_id FROM worker_hours WHERE employer_id IN (${inList(reg.employerIds)}))`);
  const idents = fixtureIdentifiers();
  const names = fixtureNames();
  const owned: string[] = [];
  const foreign: string[] = [];
  for (const c of candidates) {
    if (known.has(c.id)) continue;
    const ok = c.other_hours === 0 && c.ledger === 0
      && (!c.ssn || idents.has(c.ssn))
      && (c.ids ?? []).every((d) => idents.has(d))
      && names.has(`${c.given ?? ""} ${c.family ?? ""}`.toLowerCase());
    (ok ? owned : foreign).push(c.id);
  }
  return { owned, foreign };
}

/**
 * Delete what a previous run created. Only registered fixture records and
 * proven upload-created workers are touched; anything else refuses.
 */
async function cleanup(): Promise<void> {
  const { value: reg } = await readRegistry();
  const named = await rows<{ id: string }>(sql`
    SELECT id FROM employers WHERE name IN (${WALKTHROUGH.employerName}, ${WALKTHROUGH.otherEmployerName})`);
  const strangers = named.filter((e) => !reg.employerIds.includes(e.id));
  if (strangers.length) {
    throw new Refusal(`Refusing: ${strangers.length} employer(s) named like the fixtures were not created by this seed (${strangers.map((e) => e.id).join(", ")}). Rename or remove them by hand.`);
  }
  const { owned, foreign } = await uploadCreatedWorkers(reg);
  if (foreign.length) {
    throw new Refusal(`Refusing: worker(s) ${foreign.join(", ")} have hours at a fixture employer but are not provably fixture-owned. Nothing was deleted.`);
  }
  const existing = reg.workerIds.length ? (await rows<{ id: string }>(sql`SELECT id FROM workers WHERE id IN (${inList(reg.workerIds)})`)).map((r) => r.id) : [];
  const workerIds = [...existing, ...owned];
  const employerIds = reg.employerIds.filter((id) => named.some((e) => e.id === id));

  if (employerIds.length) {
    for (const w of await rows<{ wizard_id: string }>(sql`
      SELECT wizard_id FROM wizard_employer_monthly WHERE employer_id IN (${inList(employerIds)})`)) {
      await storage.wizards.delete(w.wizard_id);
    }
    await getClient().execute(sql`DELETE FROM worker_identity_review WHERE employer_id IN (${inList(employerIds)})`);
  }
  if (workerIds.length) {
    await getClient().execute(sql`DELETE FROM worker_identity_review WHERE worker_id IN (${inList(workerIds)})`);
  }
  const entityIds = [...employerIds, ...workerIds];
  if (entityIds.length) {
    const eaFilter = sql`SELECT id FROM ledger_ea WHERE entity_id IN (${inList(entityIds)})`;
    await getClient().execute(sql`DELETE FROM ledger WHERE ea_id IN (${eaFilter})`);
    await getClient().execute(sql`DELETE FROM ledger_ea WHERE id IN (${eaFilter})`);
  }
  for (const id of workerIds) await storage.workers.deleteWorker(id);
  for (const id of employerIds) await storage.employers.deleteEmployer(id);
  await writeRegistry({ employerIds: [], workerIds: [] });
  if (workerIds.length || employerIds.length) {
    console.log(`Removed the previous walkthrough: ${employerIds.length} employer(s), ${workerIds.length} worker(s).`);
  }
}

/** Refuse when any worker outside the fixtures already holds a fixture identifier. */
async function assertNoIdentifierCollisions(): Promise<void> {
  const digits = [...fixtureIdentifiers()].filter((d) => !/^0+$/.test(d));
  const hits = await rows<{ id: string }>(sql`
    SELECT w.id FROM workers w WHERE w.ssn IN (${inList(digits)})
    UNION SELECT wi.worker_id FROM worker_ids wi
      WHERE regexp_replace(wi.value, '[^0-9]', '', 'g') IN (${inList(digits)})`);
  if (hits.length) {
    throw new Refusal(`Refusing: ${hits.length} existing worker(s) already hold a fixture SSN or tax ID (${hits.map((h) => h.id).join(", ")}). Choose other fixture numbers; nothing was written.`);
  }
}

async function createEmployer(name: string): Promise<{ id: string; name: string }> {
  // Copy type, industry and policy from an existing hotel employer so the
  // benefit rules behave as for a real employer.
  const [template] = await rows<{ id: string; type_id: string | null; industry_id: string | null }>(sql`
    SELECT e.id, e.type_id, e.industry_id FROM employers e
    WHERE e.is_active AND EXISTS (SELECT 1 FROM employer_policy_history h WHERE h.employer_id = e.id)
      AND e.name NOT LIKE 'DUP WALKTHROUGH%'
    ORDER BY (e.name = 'TEST HOTEL') DESC, e.name LIMIT 1`);
  const employer = await storage.employers.createEmployer({
    name, isActive: true, typeId: template?.type_id ?? null, industryId: template?.industry_id ?? null,
  } as any);
  if (template) {
    const [policy] = await rows<{ policy_id: string }>(sql`
      SELECT policy_id FROM employer_policy_history WHERE employer_id = ${template.id} ORDER BY date DESC LIMIT 1`);
    if (policy) {
      await storage.employerPolicyHistory.createEmployerPolicyHistory({ employerId: employer.id, date: "2021-01-01", policyId: policy.policy_id });
    }
  }
  return employer;
}

async function ensureUser(email: string, firstName: string, lastName: string, roleId: string): Promise<{ id: string }> {
  let user = await storage.users.getUserByEmail(email);
  if (!user) {
    user = await storage.users.createUser({ email, firstName, lastName, accountStatus: "active", isActive: true } as any);
  }
  const held = await storage.users.getUserRoles(user.id);
  if (!held.some((r: any) => r.id === roleId)) await storage.users.assignRoleToUser({ userId: user.id, roleId });
  return user;
}

export async function seedWalkthrough(): Promise<{
  employerId: string; otherEmployerId: string; workers: Record<string, string>;
  staffUserId: string; employerUserId: string; accountId: string;
}> {
  await getClient().execute(sql`SELECT pg_advisory_lock(hashtext('duplicate-workers-walkthrough-seed'))`);
  try {
    await cleanup();
    await assertNoIdentifierCollisions();

    const employer = await createEmployer(WALKTHROUGH.employerName);
    const other = await createEmployer(WALKTHROUGH.otherEmployerName);
    const registry: FixtureRegistry = { employerIds: [employer.id, other.id], workerIds: [] };
    await writeRegistry(registry);

    // Employer rate on the account the hourly charge bills.
    const [hourly] = await rows<{ account: string }>(sql`
      SELECT c.account FROM plugin_configs pc JOIN plugin_configs_charge c ON c.id = pc.id
      WHERE pc.plugin_id = 'bao-hourly' AND pc.enabled AND c.employer_id IS NULL LIMIT 1`);
    if (!hourly) throw new Error("No enabled global bao-hourly charge configuration: cannot bill the walkthrough upload.");
    await storage.baoEmployerRates.bulkUpsert([{
      employerId: employer.id, accountId: hourly.account, rate: WALKTHROUGH.rate, effectiveYmd: "2026-01-01", sourceId: null,
    } as any]);

    const active = (await rows<{ id: string }>(sql`
      SELECT id FROM options_employment_status WHERE code = 'ACTIVE' OR name = 'Active' ORDER BY (code = 'ACTIVE') DESC LIMIT 1`))[0];
    if (!active) throw new Error("No Active employment status option.");

    const workers: Record<string, string> = {};
    for (const w of ON_FILE) {
      const worker = await storage.workers.createWorkerWithNameParts({ given: w.given, family: w.family, displayName: `${w.given} ${w.family}` });
      await storage.workers.updateWorkerSSN(worker.id, w.ssn);
      await storage.workers.updateWorkerContactBirthDate(worker.id, w.dob);
      await storage.workerHours.upsertWorkerHours({
        workerId: worker.id, employerId: w.other ? other.id : employer.id, employmentStatusId: active.id,
        year: WALKTHROUGH.workYear, month: WALKTHROUGH.priorMonth, day: 1, hours: PRIOR_HOURS, home: true,
      });
      workers[w.key] = worker.id;
      registry.workerIds.push(worker.id);
      await writeRegistry(registry);
    }

    // Login users: staff (with worker.merge) and an employer user for the test employer.
    let role = await storage.users.getRoleByName(WALKTHROUGH.staffRoleName);
    if (!role) role = await storage.users.createRole({ name: WALKTHROUGH.staffRoleName, description: "Fixture role for the duplicate-workers walkthrough (non-production only)." } as any);
    const rolePerms = new Set((await storage.users.getRolePermissions(role.id)).map((p: any) => p.permissionKey ?? p.key));
    for (const key of WALKTHROUGH.staffPermissions) {
      if (!rolePerms.has(key)) await storage.users.assignPermissionToRole({ roleId: role.id, permissionKey: key });
    }
    const staffUser = await ensureUser(WALKTHROUGH.staffEmail, "Walkthrough", "Staff", role.id);
    const employerRole = await storage.users.getRoleByName("employer");
    if (!employerRole) throw new Error("No 'employer' role.");
    const employerUser = await ensureUser(WALKTHROUGH.employerEmail, "Walkthrough", "Employer", employerRole.id);
    let contact = await storage.contacts.getContactByEmail(WALKTHROUGH.employerEmail);
    if (!contact) {
      contact = await storage.contacts.createContact({ given: "Walkthrough", family: "Employer", displayName: "Walkthrough Employer", email: WALKTHROUGH.employerEmail } as any);
    }
    await storage.employerContacts.create({ contactId: contact!.id, employerId: employer.id } as any);

    return { employerId: employer.id, otherEmployerId: other.id, workers, staffUserId: staffUser.id, employerUserId: employerUser.id, accountId: hourly.account };
  } finally {
    await getClient().execute(sql`SELECT pg_advisory_unlock(hashtext('duplicate-workers-walkthrough-seed'))`);
  }
}

export function uploadCsv(): string {
  return readFileSync(WALKTHROUGH.csvPath, "utf8");
}

async function main() {
  const target = assertWalkthroughEnvironment();
  const seeded = await seedWalkthrough();
  console.log(`\nDuplicate-workers walkthrough fixtures are ready (${target}).`);
  console.log(`  Test employer:  ${WALKTHROUGH.employerName}  /employers/${seeded.employerId}`);
  console.log(`  Other employer: ${WALKTHROUGH.otherEmployerName}  /employers/${seeded.otherEmployerId}`);
  console.log(`  Workers on file: ${ON_FILE.length} (prior hours ${WALKTHROUGH.priorMonth}/${WALKTHROUGH.workYear})`);
  console.log(`  Upload file: ${WALKTHROUGH.csvPath} (${UPLOAD_ROWS.length} rows) for ${WALKTHROUGH.workMonth}/${WALKTHROUGH.workYear}`);
  console.log(`  Fixture users: ${WALKTHROUGH.staffEmail} (staff + worker.merge), ${WALKTHROUGH.employerEmail} (employer user)`);
}

if (process.argv[1] && process.argv[1].endsWith("seed-duplicate-workers-walkthrough.ts")) {
  main()
    .then(() => setTimeout(() => process.exit(0), 1500))
    .catch((error) => {
      console.error(error instanceof Refusal ? `REFUSED: ${error.message}` : error);
      process.exit(1);
    });
}
