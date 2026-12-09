# Duplicate workers v2: Tuesday walkthrough (Dec 8)

These files support section 8 of the v2 spec ("S2 duplicate workers, v2: upload handling"). One test employer and one upload file cover every case. The file was run in both upload modes in development.

| File | What it is |
|---|---|
| [post_and_flag.md](post_and_flag.md) | Page for **Post and flag**: summary bar, the panel for each row, the employer total before and after staff resolve review items, worker records, and the employer-user view of the other-employer match |
| [stop_and_resolve.md](stop_and_resolve.md) | The same page for **Stop and resolve** |
| `evidence-<mode>.json` | Raw API answers each page is built from (fictional data only) |
| `scripts/oneoffs/seed-duplicate-workers-walkthrough.ts` | Rerunnable seed for the test employers, workers and login users. Refuses to run on production, and deletes only records it can prove it created. |
| `scripts/oneoffs/fixtures/duplicate-workers-walkthrough.csv` | The upload file, with 12 rows (one per case) |
| `scripts/oneoffs/run-duplicate-workers-walkthrough.ts` | Runs one mode end to end through the app's own API |
| `scripts/oneoffs/report-duplicate-workers-walkthrough.ts` | Rebuilds the two pages from the evidence files |

## Result in one paragraph

Both modes bill **$7,200.00** for November 2026: 12 rows × 100 hours × $6.00. The employer total is **$13,680.00** before and after staff resolve the review items, in both modes, so **the totals match**. No row is worker-dependent: the summary bar reports 0 worker-dependent rows, and development has only the hourly charge enabled (no ECHP configuration). Staff changes such as "not the same person" (which moves the hours to a new worker) left every charge exactly as posted.

## The test data

Test employer **DUP WALKTHROUGH EMPLOYER**, plus **DUP WALKTHROUGH OTHER EMPLOYER** for the cross-employer case. Before the upload, every worker on file has 120 hours in October 2026. The upload reports 100 Active hours for November 2026 on every row. All names and SSNs are fictional and use the 199-xx range; the ITIN is 912-70-1234.

| Row | Case | File says | On file |
|---|---|---|---|
| 1 | Scenario A | Mitchell McTester 199-11-1113 | Mitchell McTester 199-11-1112, same DOB |
| 2 | Scenario A reversed | Rita Reversal 199-11-2223 | Rita Reversal 199-11-2224 (the typo) |
| 3 | Scenario B with a document | Bonnie Changed 199-14-4441 | Bonnie Changed 199-11-3331 |
| 4 | Scenario B without a document | Bernard Nodoc 199-16-6662 | Bernard Nodoc 199-15-5552 |
| 5 | Scenario C: ITIN | Isabel Itin 912-70-1234 | nobody |
| 6 | Scenario C: all zeros, name/DOB match | Zelda Zeros 000-00-0000 | Zelda Zeros 199-17-7771, same DOB |
| 7 | Scenario C: invalid, no match | Nolan Nomatch 000-11-2222 | nobody |
| 8 | Scenario D: swapped | Alvarez Michael 199-18-8881 | Michael Alvarez, same SSN |
| 9 | Scenario D: subset | Maricruz Murillo 199-19-9991 | Maricruz Hernandez Murillo, same SSN |
| 10 | Scenario D: different name and DOB | Pat Other 199-21-1111, 6/6/95 | Dana Different, same SSN, 1/1/70 |
| 11 | Strong match at another employer | Oscar Otherplace 199-23-3331 | Oscar Otherplace 199-22-2221, same DOB, reported only by the other employer |
| 12 | Control | Edna Exact 199-24-4441 | Edna Exact, exact match |

The seed also creates two sign-in users:

- `dupwalk-staff@example.invalid`, with staff, worker, employer and `worker.merge` permissions.
- `dupwalk-employer@example.invalid`, an employer user for the test employer only.

Neither user has a password. On staging, admins reach them by masquerading.

## How to run it

### Development

```bash
# 1. Seed only (rerunnable: each run removes the previous fixtures first)
ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 npx tsx scripts/oneoffs/seed-duplicate-workers-walkthrough.ts

# 2. Or run a whole mode end to end (the app must be running on port 5000; it re-seeds first)
ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 npx tsx scripts/oneoffs/run-duplicate-workers-walkthrough.ts post_and_flag
ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 npx tsx scripts/oneoffs/run-duplicate-workers-walkthrough.ts stop_and_resolve

# 3. Rebuild the two pages from the evidence files
npx tsx scripts/oneoffs/report-duplicate-workers-walkthrough.ts
```

The runner sets the upload mode, waits 32 seconds for the settings cache, and restores the previous mode when it finishes. Set `WALKTHROUGH_STOP_AFTER=verify` to stop after Verify Workers.

File uploads need a `private` filesystem. Development had none, so this walkthrough added the in-app override `ENV_FILESYSTEMS` in the development database only. It defines a local `private` filesystem at `/home/runner/files/private`. The value must reach the app as a JSON **string**: a JSON object is ignored. Because the app's database read decodes JSON text once more, store it double-encoded (`to_jsonb('"{...escaped config...}"'::text)`), and check that the boot log says "Parsed 1 filesystem(s) from FILESYSTEMS". The app must be restarted after any change to it.

### Staging

1. **Check the prerequisites.**
   - Staging has a `private` filesystem; uploads and SSN documents need it.
   - Staging has an enabled global `bao-hourly` charge configuration. The seed refuses without one.
2. **Seed.** From a shell that can reach the staging database, set `DATABASE_URL` to staging and `PUBLIC_URL` to the staging URL (its host must contain `stg` or `staging`), then run:
   ```bash
   ALLOW_DUPLICATE_WORKERS_WALKTHROUGH=1 DUPLICATE_WORKERS_WALKTHROUGH_TARGET=staging \
     npx tsx scripts/oneoffs/seed-duplicate-workers-walkthrough.ts
   ```
   Also set `DUPLICATE_WORKERS_WALKTHROUGH_DB_HOST=<staging database host>`. Every database check uses the database the writes will actually reach: `EXTERNAL_DATABASE_URL` wins over `DATABASE_URL`, as in the app. The seed refuses in each of these cases, before writing anything:
   - the opt-in variable is missing;
   - it is running inside a deployment;
   - the database host, database name or `PUBLIC_URL` names production (`prd`, `prod` or `production`);
   - on staging, the effective database host is not exactly `DUPLICATE_WORKERS_WALKTHROUGH_DB_HOST`;
   - in development, the effective database is not the local one;
   - any existing worker already holds one of the fixture SSNs or tax IDs;
   - an employer with a fixture name, or a worker with hours at a fixture employer, was not created by the walkthrough.

   The seed records the employers and workers it creates in the variable `duplicateWorkersWalkthrough.fixtures`. A rerun deletes only those records, plus workers a walkthrough upload created. A worker counts as upload-created only when all of these hold:
   - all its hours are at a fixture employer;
   - every SSN or tax ID it carries is a fixture number;
   - its name is a fixture name;
   - it has no ledger entries of its own.
3. **Switch the mode.** As an admin, signed in to staging, open **Config → Workers → Duplicate worker uploads** (`/config/duplicate-worker-uploads`) and choose **Post and flag** or **Stop and resolve**, then select **Save**.
   To return to today's behavior, choose **Not set (warnings only)** and select **Save**. The same page also holds the optional related settings (admin-only):
   - **Levels that stop an upload** (default **Strong**, enabled in **Stop and resolve**);
   - **Let invalid tax IDs with no match post** (default off, enabled in **Stop and resolve**);
   - **Fund contact phone** and **Fund contact email**.

   Changes reach every server within 30 seconds. Uploads already checked must run **Check Workers** again after a mode change.
4. **Run the upload.**
   1. Masquerade as `dupwalk-employer@example.invalid`.
   2. Open DUP WALKTHROUGH EMPLOYER, then Monthly Hours for **November 2026**.
   3. Upload `scripts/oneoffs/fixtures/duplicate-workers-walkthrough.csv`. Map the 11 columns by their headers and choose create mode.
   4. Validate, then open Verify Workers.
   5. Stop masquerading. As staff, use the same upload's Verify step and **Workers → Identity Review** (`/workers/identity-review`) to make decisions.
5. **Run the other mode.** Rerun the seed (step 2) before switching modes, so both modes start from the same data.

## What each mode showed

- **Post and flag.** Every row posted under its provisional decision, and the employer's total was final at Process.
  - Eight review items opened, including "Which SSN is right?" for Scenario B without a document (row 4). Staff resolved all eight without changing any employer total.
  - The employer user saw "We matched this row to an existing worker. The fund may follow up." on rows matched to an existing worker. The employer had no options.
- **Stop and resolve.** 9 rows were stopped, and Verify Workers showed "9 rows are stopped in Verify Workers…". When the employer user tried to continue past Verify Workers, the server refused (HTTP 400, "Complete the current step before proceeding"), and the upload stayed on Verify. Nothing posted until every stopped row was resolved.
  - The employer was offered, in the spec's order, fix the file → pick the worker (only workers they report) → SSN document (Scenario A only) → contact the fund.
  - **Pick the worker** was offered on 6 of the 9 stopped rows: rows 1, 2, 3, 4, 6 and 10. The other 3 rows (5, 7 and 11) offered only fix the file or contact the fund.
  - The walkthrough exercised the employer's pick only on row 1. Staff decided the two Scenario B rows on the Verify step and resolved the other 6 from the review list. The upload then posted the same $7,200.00.
  - After Process, "Which SSN is right?" was open for rows 1, 2 and 4 (Scenario A, Scenario A reversed and Scenario B without a document), including row 2, which staff had resolved from the review list.

### Employer view of the other-employer Strong match (row 11)

This was the same in both modes. The employer user sees:

- the label "Possible existing worker";
- the reason "Possible duplicate of an existing worker";
- a panel saying a new worker is created and $600.00 is billed.

They do **not** see the other employer's worker in any form: no name, SSN digits, Sirius ID or DOB. They get no "pick the worker" option; Stop and resolve offers only fix the file or contact the fund. When the employer user sent the other employer's worker ID directly to the row, the server refused it:

- Post and flag: "Only the fund can change how this row is matched".
- Stop and resolve: "Choose one of the workers you report".

Opening that worker's page returned 403, "No access to this worker".

### Things the walkthrough found that differ from the spec

The walkthrough recorded these. Findings 1 and 2 have since been fixed and the walkthrough rerun; the rest are unchanged:

1. **Fixed: Scenario B without a document opened no review item in either mode.** The spec says "Without one: a review item." Now, whenever a row posts to an existing worker and saves its SSN as Reported SSN (unconfirmed), Process opens "Which SSN is right?", whoever chose the worker. The rerun shows the item for Bernard Nodoc in both modes.
2. **Fixed: in Stop and resolve, staff resolving a stopped Scenario A row closed the item for good.** Resolving a stopped row decides only which worker gets the hours. The SSN question now opens again at Process, so the rerun could confirm Rita Reversal's reported SSN in Stop and resolve too.
3. **Scenario B rows start as "Possible existing worker", not as A or D.** The new SSN is more than a keying error away. Until someone chooses "SSN changed", the provisional decision is "Creates a new worker". In Post and flag, an upload processed without that choice would create a duplicate worker that staff then merge.
4. **"Not the same person" in Post and flag behaves differently from "create new" in Stop and resolve.** In Post and flag it creates "Pat Other" without the row's birth date, and "Pat Other" stays as an alias on Dana Different. Stop and resolve's "create new" keeps the birth date and adds no alias. *Fixed since the walkthrough:* "Not the same person" now gives the new worker the row's birth date and removes the alias the row saved on the original worker, so both paths end in the same worker records.
5. **Refused employer actions returned HTTP 500 rather than a 4xx.** The message text was correct. Fixed since the walkthrough: these refusals now return 403 (not allowed for this user) or 400 (does not fit the upload as it is now) with the same message.
6. Names are saved in the existing contact-name casing ("Mctester", "Hernandez murillo"). This is existing behavior, not part of v2.

## Section 9: not decided yet

| Question | What the walkthrough showed |
|---|---|
| Which mode production uses, and which levels stop an upload | Both modes bill the same $7,200.00 and reach the same $13,680.00 employer total.<br>**Post and flag:** the employer finishes in one pass, and staff do the identity work later (8 items).<br>**Stop and resolve with Strong only:** 9 of 12 rows were stopped. That includes every Scenario C row: in this build, stop mode stops invalid tax IDs even when they match by name and DOB.<br>The employer could pick the worker on 6 stopped rows. On the other 3 rows (the ITIN, the invalid SSN with no match, and the other-employer match), the only paths were fixing the file or the fund.<br>Only one employer pick (row 1) was exercised. Whether employer picks on the other five rows give the same results as staff resolution was not tested.<br>Medium-level stops were not exercised. No fixture produced a Medium match. |
| May employers pick "Different person: create new worker" for Medium matches? | The employer was never offered "create new worker" in either mode. Their options were fix file, pick worker, SSN document and contact fund. No Medium match occurred, so this remains a design choice. Today only staff can create a new worker for a flagged row. |
| Should an invalid tax ID with no match create a worker or stop the row? | **Post and flag:** rows 5 (ITIN) and 7 (000-11-2222) created workers with no actual SSN. The value was kept as an Alternate tax ID, with a "Worker has no valid SSN" review item.<br>**Stop and resolve** (with `allowInvalidTaxId` off): both rows stopped until staff chose "create new", with the same end result.<br>Billing is identical either way. |
| Is John's BTU alias model used as is? | Not tested against John's model. This build stores aliases in its own `contact_names` table. Row 8 ("Alvarez Michael") and row 9 ("Maricruz Murillo") were saved as aliases and the legal names did not change. Matching found both rows on the exact SSN. Whether to adopt John's tables is still open. |
