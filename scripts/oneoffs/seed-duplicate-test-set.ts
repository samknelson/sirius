/**
 * Bigger synthetic test set for the duplicate checker in the BAO monthly
 * hours upload. NON-PRODUCTION ONLY.
 *
 * This is a thin wrapper around the existing walkthrough seed
 * (seed-duplicate-workers-walkthrough.ts). It adds more workers on file and
 * registers the names and SSNs used by the two upload files, then runs the
 * same seed, so every safety check and the rerunnable cleanup of that seed
 * apply unchanged:
 *   - never runs without ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1
 *   - refuses on production, inside a deployment, or on a non-local database
 *   - a rerun deletes only what the previous run (and its uploads) created
 *
 * Put this file at scripts/oneoffs/seed-duplicate-test-set.ts and run:
 *   ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 npx tsx scripts/oneoffs/seed-duplicate-test-set.ts
 *
 * Then upload upload-1-main.csv (and, as a separate upload,
 * upload-2-validate-rejects.csv) for November 2026 at DUP WALKTHROUGH EMPLOYER.
 * All names and SSNs are fictional (199-xx range, ITINs 912-7x).
 */
import {
  ON_FILE,
  UPLOAD_ROWS,
  WALKTHROUGH,
  Refusal,
  assertWalkthroughEnvironment,
  seedWalkthrough,
  fixtureIdentifiers,
} from "./seed-duplicate-workers-walkthrough";
import { sql } from "drizzle-orm";
import { storage } from "../../server/storage";
import { getClient } from "../../server/storage/transaction-context";

/**
 * Remove test workers a previous round left behind with no hours (for example
 * when an upload was deleted before its workers). The walkthrough cleanup only
 * finds workers through their hours at the test employers, so these would
 * otherwise block the next seed with "already hold a fixture SSN".
 *
 * A worker is removed only when ALL of these hold:
 *   - it holds a test SSN or tax ID, and every identifier it carries is a test one;
 *   - its name is a test name;
 *   - it has no hours anywhere and no ledger entries.
 * Anything else is left alone, and the seed's own collision check then refuses.
 */
async function removeOrphanedTestWorkers(): Promise<void> {
  const idents = fixtureIdentifiers();
  const digits = [...idents].filter((d) => !/^0+$/.test(d));
  const names = new Set([
    ...ON_FILE.map((w) => `${w.given} ${w.family}`.toLowerCase()),
    ...UPLOAD_ROWS.map((r) => `${r.first} ${r.last}`.toLowerCase()),
  ]);
  const list = sql.join(
    digits.map((d) => sql`${d}`),
    sql`, `,
  );
  const found = ((
    await getClient().execute(sql`
    SELECT w.id, c.given, c.family, w.ssn,
      (SELECT COUNT(*)::int FROM worker_hours h WHERE h.worker_id = w.id) AS hours,
      (SELECT COUNT(*)::int FROM ledger_ea ea WHERE ea.entity_id = w.id) AS ledger,
      (SELECT array_agg(regexp_replace(wi.value, '[^0-9]', '', 'g')) FROM worker_ids wi WHERE wi.worker_id = w.id) AS ids
    FROM workers w JOIN contacts c ON c.id = w.contact_id
    WHERE w.ssn IN (${list})
       OR w.id IN (SELECT wi.worker_id FROM worker_ids wi WHERE regexp_replace(wi.value, '[^0-9]', '', 'g') IN (${list}))`)
  ).rows ?? []) as Array<{
    id: string;
    given: string | null;
    family: string | null;
    ssn: string | null;
    hours: number;
    ledger: number;
    ids: string[] | null;
  }>;
  for (const w of found) {
    const name = `${w.given ?? ""} ${w.family ?? ""}`.toLowerCase();
    const provable =
      w.hours === 0 &&
      w.ledger === 0 &&
      (!w.ssn || idents.has(w.ssn)) &&
      (w.ids ?? []).every((d) => idents.has(d)) &&
      names.has(name);
    if (!provable) {
      if (w.hours === 0)
        console.log(
          `Left alone: worker ${w.id} holds a test SSN but is not provably a test worker (name "${name}", ledger ${w.ledger}).`,
        );
      continue;
    }
    await getClient().execute(
      sql`DELETE FROM worker_identity_review WHERE worker_id = ${w.id}`,
    );
    await storage.workers.deleteWorker(w.id);
    console.log(`Removed leftover test worker ${w.id} (${name}).`);
  }
}

/** Extra workers on file before the upload (other: true = reported only by the OTHER employer). */
const EXTRA_ON_FILE: Array<{
  key: string;
  given: string;
  family: string;
  ssn: string;
  dob: string;
  other?: boolean;
}> = [
  {
    key: "A2",
    given: "Tessa",
    family: "Transpose",
    ssn: "199311234",
    dob: "1984-02-14",
  },
  {
    key: "A3",
    given: "Mirna",
    family: "Middle",
    ssn: "199325678",
    dob: "1986-11-23",
  },
  {
    key: "A4",
    given: "Sergio",
    family: "Swaptypo",
    ssn: "199331111",
    dob: "1978-10-19",
  },
  {
    key: "A6",
    given: "Yolanda",
    family: "Yearoff",
    ssn: "199342222",
    dob: "1981-04-17",
  },
  {
    key: "A7",
    given: "Delia",
    family: "Dateoff",
    ssn: "199353333",
    dob: "1976-12-25",
  },
  {
    key: "A_CROSS",
    given: "Carl",
    family: "Crosstypo",
    ssn: "199364444",
    dob: "1983-03-22",
    other: true,
  },
  {
    key: "B3_NAME",
    given: "Brenda",
    family: "Borrowed",
    ssn: "199375555",
    dob: "1980-08-18",
  },
  {
    key: "B3_OWNER",
    given: "Owen",
    family: "Owner",
    ssn: "199386666",
    dob: "1972-09-27",
  },
  {
    key: "C_ITIN",
    given: "Ivan",
    family: "Itinmatch",
    ssn: "199397777",
    dob: "1991-01-21",
  },
  {
    key: "C_PLACEHOLDER",
    given: "Paula",
    family: "Placeholder",
    ssn: "199418888",
    dob: "1987-06-16",
  },
  {
    key: "D3",
    given: "Luz",
    family: "Ortega",
    ssn: "199421212",
    dob: "1989-05-28",
  },
  {
    key: "D4",
    given: "Gabriel",
    family: "Fuentes",
    ssn: "199432323",
    dob: "1974-07-30",
  },
  {
    key: "D5",
    given: "Katherine",
    family: "Nguyen",
    ssn: "199443434",
    dob: "1993-10-15",
  },
  {
    key: "D6",
    given: "Angela",
    family: "Brooks",
    ssn: "199454545",
    dob: "1985-02-26",
  },
  {
    key: "D7",
    given: "Harold",
    family: "Vance",
    ssn: "199465656",
    dob: "1969-03-14",
  },
  {
    key: "D9",
    given: "Jose",
    family: "Pena",
    ssn: "199476767",
    dob: "1982-12-13",
  },
  {
    key: "D_CROSS",
    given: "Nadia",
    family: "Elsewhere",
    ssn: "199487878",
    dob: "1990-09-19",
    other: true,
  },
  {
    key: "E2",
    given: "Ramon",
    family: "Delgado",
    ssn: "199511010",
    dob: "1977-06-24",
  },
  {
    key: "E3",
    given: "Ana",
    family: "Lopez Garcia",
    ssn: "199522020",
    dob: "1988-01-29",
  },
  {
    key: "E4",
    given: "Stephanie",
    family: "Morales",
    ssn: "199533030",
    dob: "1992-08-16",
  },
  {
    key: "E5",
    given: "Victor",
    family: "Salazar",
    ssn: "199544040",
    dob: "1980-05-20",
  },
  {
    key: "E6",
    given: "Elena",
    family: "Vargas",
    ssn: "199555050",
    dob: "1984-03-07",
  },
  {
    key: "E7",
    given: "Hector",
    family: "Ruiz",
    ssn: "199566060",
    dob: "1979-11-18",
  },
  {
    key: "E8",
    given: "Monica",
    family: "Reyes",
    ssn: "199577070",
    dob: "1986-04-22",
  },
  {
    key: "F1",
    given: "Daniel",
    family: "Kim",
    ssn: "199588080",
    dob: "1995-07-21",
  },
  {
    key: "F2",
    given: "Laura",
    family: "Chen",
    ssn: "199599090",
    dob: "1983-02-15",
  },
  {
    key: "G3",
    given: "Felix",
    family: "Double",
    ssn: "199761818",
    dob: "1981-09-23",
  },
];

/**
 * Every row of the two upload files. The seed only uses these to know which
 * names and SSNs belong to the test set (collision check and cleanup).
 */
const EXTRA_UPLOAD_ROWS: Array<{
  case: string;
  ssn: string;
  first: string;
  last: string;
  dob: string;
  expect: string;
}> = [
  {
    case: "Main file row 1: Control: exact match",
    ssn: "199-24-4441",
    first: "Edna",
    last: "Exact",
    dob: "4/4/1983",
    expect: "No flag.",
  },
  {
    case: "Main file row 2: Control: brand new person",
    ssn: "199-73-1515",
    first: "Nora",
    last: "Newhire",
    dob: "5/19/1994",
    expect: "No flag. New worker.",
  },
  {
    case: "Main file row 3: A1: last SSN digit off",
    ssn: "199-11-1113",
    first: "Mitchell",
    last: "McTester",
    dob: "1/15/1980",
    expect:
      "Stops (Strong). Fix file, or acknowledge 'our SSN on file is wrong'.",
  },
  {
    case: "Main file row 4: A1 again (use this one to test the acknowledge path, where the file is right)",
    ssn: "199-11-2223",
    first: "Rita",
    last: "Reversal",
    dob: "3/3/1982",
    expect: "Stops (Strong). Same options as row 3.",
  },
  {
    case: "Main file row 5: A2: two neighboring SSN digits swapped",
    ssn: "199-31-1243",
    first: "Tessa",
    last: "Transpose",
    dob: "2/14/1984",
    expect: "Stops (Strong). Same options as row 3.",
  },
  {
    case: "Main file row 6: A3: one middle SSN digit off",
    ssn: "199-37-5678",
    first: "Mirna",
    last: "Middle",
    dob: "11/23/1986",
    expect: "Stops (Strong). Same options as row 3.",
  },
  {
    case: "Main file row 7: A4: SSN digit off and first/last name swapped",
    ssn: "199-33-1112",
    first: "Swaptypo",
    last: "Sergio",
    dob: "10/19/1978",
    expect: "Stops (Strong). Same options as row 3.",
  },
  {
    case: "Main file row 8: A6: SSN digit off and one digit of the birth year off",
    ssn: "199-34-2223",
    first: "Yolanda",
    last: "Yearoff",
    dob: "4/17/1987",
    expect: "Stops (Strong). Fix file only.",
  },
  {
    case: "Main file row 9: A7: SSN digit off and a completely different DOB",
    ssn: "199-35-3334",
    first: "Delia",
    last: "Dateoff",
    dob: "5/9/1990",
    expect:
      "Stops (Medium). Today it also offers 'This is a new worker'; fix file only once the cleanup request is built.",
  },
  {
    case: "Main file row 10: SSN digit off, but the worker is reported only by the OTHER employer",
    ssn: "199-36-4445",
    first: "Carl",
    last: "Crosstypo",
    dob: "3/22/1983",
    expect:
      "Stops (Strong). Fix file only. Employer sees no details of the worker.",
  },
  {
    case: "Main file row 11: B1 / E1: same name and DOB, unrelated new SSN (use for 'SSN changed' with a document)",
    ssn: "199-14-4441",
    first: "Bonnie",
    last: "Changed",
    dob: "5/5/1979",
    expect: "Stops (Strong). Fix file, 'SSN changed', or 'different person'.",
  },
  {
    case: "Main file row 12: B2: same as row 11 (use for 'SSN changed' without a document, or 'different person')",
    ssn: "199-16-6662",
    first: "Bernard",
    last: "Nodoc",
    dob: "6/21/1981",
    expect: "Stops (Strong). Same options as row 11.",
  },
  {
    case: "Main file row 13: E2: unrelated new SSN and first/last name swapped",
    ssn: "199-61-0101",
    first: "Delgado",
    last: "Ramon",
    dob: "6/24/1977",
    expect: "Stops (Strong). Same options as row 11.",
  },
  {
    case: "Main file row 14: E3: unrelated new SSN and one of two last names dropped",
    ssn: "199-62-0202",
    first: "Ana",
    last: "Garcia",
    dob: "1/29/1988",
    expect: "Stops (Strong). Same options as row 11.",
  },
  {
    case: "Main file row 15: E4: unrelated new SSN and first name misspelled",
    ssn: "199-63-0303",
    first: "Stefanie",
    last: "Morales",
    dob: "8/16/1992",
    expect: "Stops (Medium). Fix file, or 'This is a new worker'.",
  },
  {
    case: "Main file row 16: E5: unrelated new SSN and first name as an initial",
    ssn: "199-64-0404",
    first: "V",
    last: "Salazar",
    dob: "5/20/1980",
    expect: "Stops (Medium). Same options as row 15.",
  },
  {
    case: "Main file row 17: E6: unrelated new SSN and day/month of the DOB swapped",
    ssn: "199-65-0505",
    first: "Elena",
    last: "Vargas",
    dob: "7/3/1984",
    expect: "Stops (Medium). Same options as row 15.",
  },
  {
    case: "Main file row 18: E7: unrelated new SSN and one digit of the birth year off",
    ssn: "199-66-0606",
    first: "Hector",
    last: "Ruiz",
    dob: "11/18/1978",
    expect: "Stops (Medium). Same options as row 15.",
  },
  {
    case: "Main file row 19: E8: SSN digit off and a different last name (married name plus typo)",
    ssn: "199-57-7071",
    first: "Monica",
    last: "Thompson",
    dob: "4/22/1986",
    expect:
      "Stops (Medium). Today offers 'This is a new worker'; fix file only once the cleanup request is built.",
  },
  {
    case: "Main file row 20: H1: same name and DOB as a worker reported only by the OTHER employer, new SSN",
    ssn: "199-23-3331",
    first: "Oscar",
    last: "Otherplace",
    dob: "2/2/1988",
    expect:
      "Stops (Strong). Fix file only. Plain note, no name, SSN or DOB of the other worker.",
  },
  {
    case: "Main file row 21: C1: ITIN for a worker on file",
    ssn: "912-71-2345",
    first: "Ivan",
    last: "Itinmatch",
    dob: "1/21/1991",
    expect:
      "Does NOT stop. Matched by name and DOB. On Process the ITIN is saved as Alternate tax ID and staff get a review item.",
  },
  {
    case: "Main file row 22: C2: all zeros for a worker on file",
    ssn: "000-00-0000",
    first: "Zelda",
    last: "Zeros",
    dob: "7/7/1990",
    expect: "Does NOT stop. Matched by name and DOB. Staff get a review item.",
  },
  {
    case: "Main file row 23: C3: 123-45-6789 for a worker on file",
    ssn: "123-45-6789",
    first: "Paula",
    last: "Placeholder",
    dob: "6/16/1987",
    expect: "Does NOT stop. Same as row 22.",
  },
  {
    case: "Main file row 24: D1: correct SSN, first/last name swapped",
    ssn: "199-18-8881",
    first: "Alvarez",
    last: "Michael",
    dob: "8/8/1975",
    expect: "No flag. Name saved as an alias on Process.",
  },
  {
    case: "Main file row 25: D2: correct SSN, one of two last names dropped",
    ssn: "199-19-9991",
    first: "Maricruz",
    last: "Murillo",
    dob: "9/9/1985",
    expect: "No flag. Alias.",
  },
  {
    case: "Main file row 26: D3: correct SSN, second last name added",
    ssn: "199-42-1212",
    first: "Luz",
    last: "Ortega Ramirez",
    dob: "5/28/1989",
    expect: "No flag. Alias.",
  },
  {
    case: "Main file row 27: D4: correct SSN, first name as an initial",
    ssn: "199-43-2323",
    first: "G",
    last: "Fuentes",
    dob: "7/30/1974",
    expect: "No flag. Alias.",
  },
  {
    case: "Main file row 28: D5: correct SSN, first name misspelled",
    ssn: "199-44-3434",
    first: "Kathrine",
    last: "Nguyen",
    dob: "10/15/1993",
    expect: "No flag. Alias.",
  },
  {
    case: "Main file row 29: D6: correct SSN, different last name (married)",
    ssn: "199-45-4545",
    first: "Angela",
    last: "Castillo",
    dob: "2/26/1985",
    expect: "No flag. Alias.",
  },
  {
    case: "Main file row 30: D7: correct SSN and DOB, completely different name",
    ssn: "199-46-5656",
    first: "Tomas",
    last: "Rivera",
    dob: "3/14/1969",
    expect: "No flag. Alias. Worth a look: is that what the fund wants?",
  },
  {
    case: "Main file row 31: D9: correct SSN, accents, all caps and Jr",
    ssn: "199-47-6767",
    first: "JOSÉ",
    last: "PEÑA JR",
    dob: "12/13/1982",
    expect: "No flag. Treated as the same name.",
  },
  {
    case: "Main file row 32: Correct SSN, name swapped, worker reported only by the OTHER employer",
    ssn: "199-48-7878",
    first: "Elsewhere",
    last: "Nadia",
    dob: "9/19/1990",
    expect:
      "Does NOT stop. Attaches; staff get a review item (worker this employer hasn't reported before).",
  },
  {
    case: "Main file row 33: F1: 'twin': unrelated SSN, same last name and DOB, different first name",
    ssn: "199-68-0808",
    first: "David",
    last: "Kim",
    dob: "7/21/1995",
    expect: "No flag. New worker.",
  },
  {
    case: "Main file row 34: F2: unrelated SSN, same name, different DOB (year and month)",
    ssn: "199-69-0909",
    first: "Laura",
    last: "Chen",
    dob: "10/15/1971",
    expect: "No flag. New worker.",
  },
  {
    case: "Main file row 35: G3a: exact match (first of two rows for the same worker)",
    ssn: "199-76-1818",
    first: "Felix",
    last: "Double",
    dob: "9/23/1981",
    expect: "No flag.",
  },
  {
    case: "Main file row 36: G3b: same worker again with the last SSN digit off",
    ssn: "199-76-1819",
    first: "Felix",
    last: "Double",
    dob: "9/23/1981",
    expect:
      "Stops (Strong) like row 3. Watch: the panel should say a later row for the same worker replaces the earlier one.",
  },
  {
    case: "Main file row 37: G1a: new person, first of two rows",
    ssn: "199-74-1616",
    first: "Walter",
    last: "Twice",
    dob: "12/20/1975",
    expect: "No flag expected.",
  },
  {
    case: "Main file row 38: G1b: same new person, different SSN",
    ssn: "199-75-1717",
    first: "Walter",
    last: "Twice",
    dob: "12/20/1975",
    expect:
      "Watch: I expect no flag today, because rows are only compared with workers already on file. Tell me what you see.",
  },
  {
    case: "Rejects file row 1: Control: exact match",
    ssn: "199-24-4441",
    first: "Edna",
    last: "Exact",
    dob: "4/4/1983",
    expect: "No error.",
  },
  {
    case: "Rejects file row 2: B3: Brenda's name and DOB with Owen Owner's SSN",
    ssn: "199-38-6666",
    first: "Brenda",
    last: "Borrowed",
    dob: "8/18/1980",
    expect:
      "Error: 'This SSN belongs to a different worker in our records.' It may add a hint that a worker you report has this name and DOB.",
  },
  {
    case: "Rejects file row 3: D8: Dana Different's SSN with a different name and DOB",
    ssn: "199-21-1111",
    first: "Pat",
    last: "Other",
    dob: "6/6/1995",
    expect:
      "Error: 'This SSN is on file for someone with a different name and date of birth.'",
  },
  {
    case: "Rejects file row 4: C8: ITIN, nobody on file",
    ssn: "912-70-1234",
    first: "Isabel",
    last: "Itin",
    dob: "12/12/1992",
    expect: "Error: invalid SSN that matches no worker.",
  },
  {
    case: "Rejects file row 5: C8: invalid SSN, nobody on file",
    ssn: "000-11-2222",
    first: "Nolan",
    last: "Nomatch",
    dob: "3/13/1993",
    expect: "Error: invalid SSN that matches no worker.",
  },
  {
    case: "Rejects file row 6: F3: placeholder DOB",
    ssn: "199-72-1414",
    first: "Grace",
    last: "Park",
    dob: "1/1/1900",
    expect:
      "Error in stop mode: 'Date of birth looks like a placeholder or is in the future.'",
  },
  {
    case: "Rejects file row 7: F4: future DOB",
    ssn: "199-77-1919",
    first: "Fiona",
    last: "Future",
    dob: "1/1/2030",
    expect: "Error in stop mode, same message as row 6.",
  },
];

async function main() {
  const target = assertWalkthroughEnvironment();

  // Extend the walkthrough's lists in place. The original entries stay, so a
  // database that already holds the Dec 8 walkthrough is cleaned up correctly.
  const haveKeys = new Set(ON_FILE.map((w) => w.key));
  for (const w of EXTRA_ON_FILE) if (!haveKeys.has(w.key)) ON_FILE.push(w);
  const haveRows = new Set(
    UPLOAD_ROWS.map((r) => `${r.ssn}|${r.first}|${r.last}`),
  );
  for (const r of EXTRA_UPLOAD_ROWS)
    if (!haveRows.has(`${r.ssn}|${r.first}|${r.last}`)) UPLOAD_ROWS.push(r);

  // Deleting workers runs the app's alter hooks, which only work after the
  // app's registration phase has been closed. A script has to do that itself.
  // This is the same sequence the S1 migration loaders and
  // repair-charge-directed-payments.ts use. No HTTP server, cron or queue starts.
  const { alterHooks } = await import("@shared/alter");
  if (!alterHooks.isClosed()) {
    const { componentStartups } = await import(
      "../../server/generated/component-startups"
    );
    const { getComponentById } = await import("@shared/components");
    const { setCatalogComponentSource } = await import("@shared/catalog");
    const { registerAlterCatalog } = await import("@shared/alter/catalog");
    const cache = await import("../../server/services/component/cache");
    const { setMetadataComponentGate } = await import(
      "../../server/storage/entity-metadata-component-gate"
    );
    const { closeSnapshotCaptureRegistration } = await import(
      "../../server/services/snapshots/capture"
    );
    const { closeSnapshotEntityRegistration } = await import(
      "../../server/modules/snapshots"
    );

    for (const contribution of componentStartups)
      await contribution.register?.();
    await cache.loadComponentCache();
    setCatalogComponentSource({
      isEnabled: cache.isComponentEnabledSync,
      getRevision: cache.getComponentCacheRevision,
    });
    setMetadataComponentGate(cache.isComponentEnabledSync);
    closeSnapshotCaptureRegistration();
    closeSnapshotEntityRegistration();
    alterHooks.close({
      isKnown: (id: string) => getComponentById(id) !== undefined,
      isEnabled: async (id: string) => cache.isComponentEnabledSync(id),
      isEnabledSync: cache.isComponentEnabledSync,
    });
    registerAlterCatalog();
  }

  await removeOrphanedTestWorkers();

  const seeded = await seedWalkthrough();

  // Make sure the matcher can see the new workers right away instead of
  // waiting for the index sync cron. Not fatal if it fails.
  try {
    const { refreshWorkerMatchIndex } = await import(
      "../../components/worker.duplicates/server/storage/workers/match-index"
    );
    await refreshWorkerMatchIndex(Object.values(seeded.workers));
    console.log(
      `Match index refreshed for ${Object.keys(seeded.workers).length} workers.`,
    );
  } catch (error) {
    console.warn(
      "Could not refresh the match index now; the index sync cron will pick the workers up.",
      error,
    );
  }

  console.log(`\nDuplicate test set is ready (${target}).`);
  console.log(
    `  Test employer:  ${WALKTHROUGH.employerName}  /employers/${seeded.employerId}`,
  );
  console.log(
    `  Other employer: ${WALKTHROUGH.otherEmployerName}  /employers/${seeded.otherEmployerId}`,
  );
  console.log(
    `  Workers on file: ${ON_FILE.length} (each with hours in ${WALKTHROUGH.priorMonth}/${WALKTHROUGH.workYear})`,
  );
  console.log(
    `  Upload month: ${WALKTHROUGH.workMonth}/${WALKTHROUGH.workYear}`,
  );
  console.log(
    `  Users: ${WALKTHROUGH.staffEmail} (staff + worker.merge), ${WALKTHROUGH.employerEmail} (employer user)`,
  );
}

main()
  .then(() => setTimeout(() => process.exit(0), 1500))
  .catch((error) => {
    console.error(
      error instanceof Refusal ? `REFUSED: ${error.message}` : error,
    );
    process.exit(1);
  });
