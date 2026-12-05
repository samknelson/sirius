# Duplicate workers walkthrough: Stop and resolve (`stop_and_resolve`)

Run 2026-12-05 05:28 UTC in development, generated from `evidence-stop_and_resolve.json`. Test employer **DUP WALKTHROUGH EMPLOYER**, upload month November 2026, 12 rows of 100 Active hours each at $6.00/hour. All names and numbers are fictional.

## Summary bar (Verify Workers, as first shown)

| Flagged rows | By scenario | Hours | Dollars | Worker-dependent rows | Rows blocking the upload |
|---|---|---|---|---|---|
| 11 | Scenario A: 2 · Possible existing worker: 3 · Scenario C: 3 · Scenario D: 3 | 1100 | $6,600.00 | 0 | 9 |

Blocker message shown on Verify Workers: _9 rows are stopped in Verify Workers. Fix the file and re-upload, resolve them on the Verify step, or wait for the fund to resolve them._

Employer tried to continue past Verify Workers while rows were stopped: HTTP 400, "Complete the current step before proceeding"; the upload stayed on the "verify" step.

After the staff decisions listed below, just before Process:

| Flagged rows | By scenario | Hours | Dollars | Worker-dependent rows | Rows blocking the upload |
|---|---|---|---|---|---|
| 11 | Scenario A: 2 · Scenario B: 2 · Scenario C: 3 · Scenario D: 3 · Possible existing worker: 1 | 1100 | $6,600.00 | 0 | 0 |


## Row panels

Each panel is the impact panel staff saw when Verify Workers first ran, followed by what actually happened. Row 12 (Edna Exact) matched exactly and is not flagged.

### Row 1: Scenario A

File: Mitchell McTester, SSN ending 1113, DOB 1/15/80. On file as 199-11-1112, same name and DOB: apparent keying error.

| | Scenario A: apparent SSN keying error (strong match) · **stopped** |
|---|---|
| Reasons | Which SSN is right?; This SSN differs slightly from a worker already on file. Please check your file. |
| Worker record | Posts to Mitchell McTester; Adds Reported SSN ending 1113 as an alternate ID |
| Hours | 100 hours for Nov 2026 go to Mitchell McTester |
| Benefits | Counts toward Mitchell McTester's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This SSN differs slightly from a worker already on file. Please check your file. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Scenario A: apparent SSN keying error; note: none; workers offered: Mitchell McTester; options: fix_file, pick_worker, ssn_document, contact_fund |
| Decision before Process | attach by the employer: Posts to Mitchell McTester; Saves "Mitchell McTester" as another name the worker is known by; Adds Reported SSN ending 1113 as an alternate ID |
| Review item after Process | Scenario A: apparent SSN keying error → staff: confirm-ssn keep_actual (HTTP 200) |

### Row 2: Scenario A reversed

File: Rita Reversal, SSN ending 2223, DOB 3/3/82. On file as 199-11-2224 (the typo); staff confirm the reported SSN is right.

| | Scenario A: apparent SSN keying error (strong match) · **stopped** |
|---|---|
| Reasons | Which SSN is right?; This SSN differs slightly from a worker already on file. Please check your file. |
| Worker record | Posts to Rita Reversal; Adds Reported SSN ending 2223 as an alternate ID |
| Hours | 100 hours for Nov 2026 go to Rita Reversal |
| Benefits | Counts toward Rita Reversal's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This SSN differs slightly from a worker already on file. Please check your file. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Scenario A: apparent SSN keying error; note: none; workers offered: Rita Reversal; options: fix_file, pick_worker, ssn_document, contact_fund |
| Decision before Process | attach by staff: Posts to Rita Reversal; Saves "Rita Reversal" as another name the worker is known by; Adds Reported SSN ending 2223 as an alternate ID |
| Action | stopped: Scenario A reversed → use_existing: HTTP 200 |
| Review item after Process | Scenario A: apparent SSN keying error → staff: confirm-ssn use_reported (HTTP 200) |

### Row 3: Scenario B with a document

File: Bonnie Changed, SSN ending 4441, DOB 5/5/79. Genuinely new SSN; staff choose 'SSN changed' and attach the SSN document.

| | Possible existing worker (strong match) · **stopped** |
|---|---|
| Reasons | Possible duplicate of an existing worker; This worker may already be in our system. Please check your file or contact the fund. |
| Worker record | Creates a new worker |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This worker may already be in our system. Please check your file or contact the fund. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Possible existing worker; note: none; workers offered: Bonnie Changed; options: fix_file, pick_worker, contact_fund |
| Decision before Process | ssn_changed by staff (now Scenario B: genuinely changed SSN): Posts to Bonnie Changed; Replaces the worker's SSN with the SSN ending 4441 (the old SSN is kept as Previous SSN) |
| Action | B with a document: HTTP 200 |

### Row 4: Scenario B without a document

File: Bernard Nodoc, SSN ending 6662, DOB 6/21/81. Genuinely new SSN; staff choose 'SSN changed' with no document.

| | Possible existing worker (strong match) · **stopped** |
|---|---|
| Reasons | Possible duplicate of an existing worker; This worker may already be in our system. Please check your file or contact the fund. |
| Worker record | Creates a new worker |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This worker may already be in our system. Please check your file or contact the fund. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Possible existing worker; note: none; workers offered: Bernard Nodoc; options: fix_file, pick_worker, contact_fund |
| Decision before Process | ssn_changed by staff (now Scenario B: genuinely changed SSN): Posts to Bernard Nodoc; Adds Reported SSN ending 6662 as an alternate ID |
| Action | B without a document: HTTP 200 |
| Review item after Process | Scenario B: genuinely changed SSN → staff: confirm-ssn keep_actual (HTTP 200) |

### Row 5: Scenario C: ITIN

File: Isabel Itin, SSN ending 1234, DOB 12/12/92. ITIN, nobody on file: new worker with no actual SSN.

| | Scenario C: invalid tax ID · **stopped** |
|---|---|
| Reasons | Worker has no valid SSN; This SSN isn't valid. Please check your file. |
| Worker record | Creates a new worker with no actual SSN; Adds Alternate tax ID ending 1234 |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This SSN isn't valid. Please check your file. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Scenario C: invalid tax ID; note: none; workers offered: none; options: fix_file, contact_fund |
| Decision before Process | create by staff: Creates a new worker with no actual SSN; Adds Alternate tax ID ending 1234 |
| Action | stopped: Scenario C: ITIN → create_new: HTTP 200 |

### Row 6: Scenario C: all zeros, name/DOB match

File: Zelda Zeros, SSN ending 0000, DOB 7/7/90. Placeholder SSN; attaches by name and DOB.

| | Scenario C: invalid tax ID (strong match) · **stopped** |
|---|---|
| Reasons | Worker has no valid SSN; This SSN isn't valid. Please check your file. |
| Worker record | Posts to Zelda Zeros |
| Hours | 100 hours for Nov 2026 go to Zelda Zeros |
| Benefits | Counts toward Zelda Zeros's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This SSN isn't valid. Please check your file. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Scenario C: invalid tax ID; note: none; workers offered: Zelda Zeros; options: fix_file, pick_worker, contact_fund |
| Decision before Process | attach by staff: Posts to Zelda Zeros; Saves "Zelda Zeros" as another name the worker is known by |
| Action | stopped: Scenario C: all zeros, name/DOB match → use_existing: HTTP 200 |

### Row 7: Scenario C: invalid, no match

File: Nolan Nomatch, SSN ending 2222, DOB 3/13/93. Invalid SSN, nobody on file.

| | Scenario C: invalid tax ID · **stopped** |
|---|---|
| Reasons | Worker has no valid SSN; This SSN isn't valid. Please check your file. |
| Worker record | Creates a new worker with no actual SSN; Adds Alternate tax ID ending 2222 |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This SSN isn't valid. Please check your file. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Scenario C: invalid tax ID; note: none; workers offered: none; options: fix_file, contact_fund |
| Decision before Process | create by staff: Creates a new worker with no actual SSN; Adds Alternate tax ID ending 2222 |
| Action | stopped: Scenario C: invalid, no match → create_new: HTTP 200 |

### Row 8: Scenario D: Alvarez Michael

File: Alvarez Michael, SSN ending 8881, DOB 8/8/75. Same SSN, first and last name swapped.

| | Scenario D: name variation |
|---|---|
| Reasons |  |
| Worker record | Posts to Michael Alvarez; Saves "Alvarez Michael" as another name the worker is known by |
| Hours | 100 hours for Nov 2026 go to Michael Alvarez |
| Benefits | Counts toward Michael Alvarez's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | No follow-up review. |
| Employer sees | Scenario D: name variation; note: none; workers offered: Michael Alvarez; options: none |

### Row 9: Scenario D: Maricruz Murillo

File: Maricruz Murillo, SSN ending 9991, DOB 9/9/85. Same SSN, shorter form of 'Maricruz Hernandez Murillo'.

| | Scenario D: name variation |
|---|---|
| Reasons |  |
| Worker record | Posts to Maricruz Hernandez Murillo; Saves "Maricruz Murillo" as another name the worker is known by |
| Hours | 100 hours for Nov 2026 go to Maricruz Hernandez Murillo |
| Benefits | Counts toward Maricruz Hernandez Murillo's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | No follow-up review. |
| Employer sees | Scenario D: name variation; note: none; workers offered: Maricruz Hernandez Murillo; options: none |

### Row 10: Scenario D: different name and DOB

File: Pat Other, SSN ending 1111, DOB 6/6/95. Same SSN as Dana Different, different name and DOB.

| | Scenario D: name variation (strong match) · **stopped** |
|---|---|
| Reasons | SSN belongs to someone with a different name and birth date; This SSN belongs to someone with a different name and birth date. Please check your file. |
| Worker record | Posts to Dana Different; Saves "Pat Other" as another name the worker is known by |
| Hours | 100 hours for Nov 2026 go to Dana Different |
| Benefits | Counts toward Dana Different's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This SSN belongs to someone with a different name and birth date. Please check your file. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Scenario D: name variation; note: none; workers offered: Dana Different; options: fix_file, pick_worker, contact_fund |
| Decision before Process | create by staff: Creates a new worker with no actual SSN |
| Action | stopped: Scenario D: different name and DOB → create_new: HTTP 200 |

### Row 11: Strong match at another employer

File: Oscar Otherplace, SSN ending 3331, DOB 2/2/88. Same name and DOB as a worker reported only by the other employer.

| | Possible existing worker (strong match) · **stopped** |
|---|---|
| Reasons | Possible duplicate of an existing worker; This worker may already be in our system. Please check your file or contact the fund. |
| Worker record | Creates a new worker |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Fund review item open: Employer is waiting. |
| Why it stops | This worker may already be in our system. Please check your file or contact the fund. Fix the file and re-upload, pick the worker, upload an SSN document, or contact the fund. |
| Employer sees | Possible existing worker; note: none; workers offered: none; options: fix_file, contact_fund |
| Decision before Process | create by staff: Creates a new worker |
| Action | stopped: Strong match at another employer → create_new: HTTP 200 |

### Row 12: Control: exact match

File: Edna Exact, SSN ending 4441, DOB 4/4/83. Exact match; not flagged.

Not flagged: posted as an exact match.

## Employer total

The employer's ledger balance on the test employer's Health Fund account (October 2026 is the prior month seeded with the workers; November 2026 is this upload).

| Moment | October 2026 | November 2026 (this upload) | Total |
|---|---|---|---|
| Before the upload | $6,480.00 | $0.00 | $6,480.00 |
| Before staff resolve the review items (nothing can post; total the panels promise) | $6,480.00 | $7,200.00 (projected) | $13,680.00 |
| After staff resolve the stopped rows and the upload is processed | $6,480.00 | $7,200.00 | $13,680.00 |
| After staff close the remaining review items | $6,480.00 | $7,200.00 | $13,680.00 |

**The totals match.** No worker-dependent charge applied: the summary bar counts 0 worker-dependent rows, and development has only the hourly charge enabled (no ECHP configuration), so every row bills hours × rate whichever worker it goes to.

November 2026 ledger lines after the review items were resolved (memos name the worker the hours were first posted to; a later move leaves the charge exactly as posted):

- $600.00: BAO Hourly: Bernard Nodoc (***5552) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Bonnie Changed (***4441) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Edna Exact (***4441) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Isabel Itin — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Maricruz Hernandez Murillo (***9991) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Michael Alvarez (***8881) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Mitchell McTester (***1112) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Nolan Nomatch — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Oscar Otherplace (***3331) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Pat Other — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Rita Reversal (***2224) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Zelda Zeros (***7771) — 100 hrs @ $6/hr (November 2026)

## Worker records after everything was resolved

| Worker | DOB | Actual SSN | Alternate IDs | Aliases | Hours |
|---|---|---|---|---|---|
| Michael Alvarez | 1975-08-08 | ending 8881 | none | Alvarez Michael | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Bonnie Changed | 1979-05-05 | ending 4441 | Previous SSN ending 3331 | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Dana Different | 1970-01-01 | ending 1111 | none | none | 2026-10 120h (test employer) |
| Edna Exact | 1983-04-04 | ending 4441 | none | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Maricruz Hernandez murillo | 1985-09-09 | ending 9991 | none | Maricruz Murillo | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Isabel Itin | 1992-12-12 | none | Alternate tax ID ending 1234 | none | 2026-11 100h (test employer) |
| Mitchell Mctester | 1980-01-15 | ending 1112 | Incorrectly reported SSN ending 1113 | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Bernard Nodoc | 1981-06-21 | ending 5552 | Incorrectly reported SSN ending 6662 | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Nolan Nomatch | 1993-03-13 | none | Alternate tax ID ending 2222 | none | 2026-11 100h (test employer) |
| Pat Other | 1995-06-06 | none | none | none | 2026-11 100h (test employer) |
| Oscar Otherplace | 1988-02-02 | ending 2221 | none | none | 2026-10 120h (other employer) |
| Oscar Otherplace | 1988-02-02 | ending 3331 | none | none | 2026-11 100h (test employer) |
| Rita Reversal | 1982-03-03 | ending 2223 | Incorrectly reported SSN ending 2224 | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Zelda Zeros | 1990-07-07 | ending 7771 | none | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |

## Employer-user view of the other-employer Strong match (row 11)

Signed in as the fixture employer user (dupwalk-employer@example.invalid), who reports only for the test employer. Oscar Otherplace is on file only through DUP WALKTHROUGH OTHER EMPLOYER.

- Label and reason shown: "Possible existing worker", "Possible duplicate of an existing worker; This worker may already be in our system. Please check your file or contact the fund.".
- Panel: Creates a new worker; 100 hours for Nov 2026 go to a new worker; $600.00 billed now. Same as if this row had matched exactly.
- Stop message: "This worker may already be in our system. Please check your file or contact the fund."
- Workers offered: none (the other employer's worker is not named, and no name, SSN digits, Sirius ID or DOB of the match is shown).
- Options: fix_file, contact_fund.
- Scenario A: pick the worker I report: HTTP 200.
- Other-employer match: name the other employer's worker by id: HTTP 500, "Choose one of the workers you report".
- Opening the other employer's worker directly (`GET /api/workers/:id`): HTTP 403, "No access to this worker".

## Run log

- Seeded employer 7168f261-4e6c-4b8a-807b-68d8090acb03
- Upload mode set to stop_and_resolve; waiting 32s for the settings cache
- Employer created upload f95ce0be-8d70-4cbb-aff4-d813ca4ce545
- Validate: {"valid":12,"invalid":0}
- Verify Workers ran; employer and staff views captured
- Staff: B with a document -> 200
- Staff: B without a document -> 200
- Employer tried to continue past Verify with rows stopped -> 400 "Complete the current step before proceeding"; wizard is on "verify"
- Employer picked the reported worker for Scenario A row -> 200
- Employer tried to attach the other employer's worker -> 500 "Choose one of the workers you report"
- Staff resolved stopped row 1 (Scenario A reversed) as use_existing -> 200
- Staff resolved stopped row 4 (Scenario C: ITIN) as create_new -> 200
- Staff resolved stopped row 5 (Scenario C: all zeros, name/DOB match) as use_existing -> 200
- Staff resolved stopped row 6 (Scenario C: invalid, no match) as create_new -> 200
- Staff resolved stopped row 9 (Scenario D: different name and DOB) as create_new -> 200
- Staff resolved stopped row 10 (Strong match at another employer) as create_new -> 200
- Processed
- Staff review row 0 (Scenario A) confirm-ssn keep_actual -> 200
- Staff review row 1 (Scenario A reversed) confirm-ssn use_reported -> 200
- Staff review row 3 (Scenario B without a document) confirm-ssn keep_actual -> 200
- Upload mode restored to unset
