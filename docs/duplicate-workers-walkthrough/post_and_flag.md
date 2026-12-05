# Duplicate workers walkthrough: Post and flag (`post_and_flag`)

Run 2026-12-05 05:27 UTC in development, generated from `evidence-post_and_flag.json`. Test employer **DUP WALKTHROUGH EMPLOYER**, upload month November 2026, 12 rows of 100 Active hours each at $6.00/hour. All names and numbers are fictional.

## Summary bar (Verify Workers, as first shown)

| Flagged rows | By scenario | Hours | Dollars | Worker-dependent rows | Rows blocking the upload |
|---|---|---|---|---|---|
| 11 | Scenario A: 2 · Possible existing worker: 3 · Scenario C: 3 · Scenario D: 3 | 1100 | $6,600.00 | 0 | 0 |


After the staff decisions listed below, just before Process:

| Flagged rows | By scenario | Hours | Dollars | Worker-dependent rows | Rows blocking the upload |
|---|---|---|---|---|---|
| 11 | Scenario A: 2 · Scenario B: 2 · Scenario C: 3 · Scenario D: 3 · Possible existing worker: 1 | 1100 | $6,600.00 | 0 | 0 |


## Row panels

Each panel is the impact panel staff saw when Verify Workers first ran, followed by what actually happened. Row 12 (Edna Exact) matched exactly and is not flagged.

### Row 1: Scenario A

File: Mitchell McTester, SSN ending 1113, DOB 1/15/80. On file as 199-11-1112, same name and DOB: apparent keying error.

| | Scenario A: apparent SSN keying error (strong match) |
|---|---|
| Reasons | Which SSN is right? |
| Worker record | Posts to Mitchell McTester; Adds Reported SSN ending 1113 as an alternate ID |
| Hours | 100 hours for Nov 2026 go to Mitchell McTester |
| Benefits | Counts toward Mitchell McTester's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: Which SSN is right?. |
| Employer sees | Scenario A: apparent SSN keying error; note: We matched this row to an existing worker. The fund may follow up.; workers offered: Mitchell McTester; options: none |
| Review item after Process | Scenario A: apparent SSN keying error → staff: confirm-ssn keep_actual (HTTP 200) |

### Row 2: Scenario A reversed

File: Rita Reversal, SSN ending 2223, DOB 3/3/82. On file as 199-11-2224 (the typo); staff confirm the reported SSN is right.

| | Scenario A: apparent SSN keying error (strong match) |
|---|---|
| Reasons | Which SSN is right? |
| Worker record | Posts to Rita Reversal; Adds Reported SSN ending 2223 as an alternate ID |
| Hours | 100 hours for Nov 2026 go to Rita Reversal |
| Benefits | Counts toward Rita Reversal's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: Which SSN is right?. |
| Employer sees | Scenario A: apparent SSN keying error; note: We matched this row to an existing worker. The fund may follow up.; workers offered: Rita Reversal; options: none |
| Review item after Process | Scenario A: apparent SSN keying error → staff: confirm-ssn use_reported (HTTP 200) |

### Row 3: Scenario B with a document

File: Bonnie Changed, SSN ending 4441, DOB 5/5/79. Genuinely new SSN; staff choose 'SSN changed' and attach the SSN document.

| | Possible existing worker (strong match) |
|---|---|
| Reasons | Possible duplicate of an existing worker |
| Worker record | Creates a new worker |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: Possible duplicate of an existing worker. |
| Employer sees | Possible existing worker; note: none; workers offered: Bonnie Changed; options: none |
| Decision before Process | ssn_changed by staff (now Scenario B: genuinely changed SSN): Posts to Bonnie Changed; Replaces the worker's SSN with the SSN ending 4441 (the old SSN is kept as Previous SSN) |
| Action | B with a document: HTTP 200 |

### Row 4: Scenario B without a document

File: Bernard Nodoc, SSN ending 6662, DOB 6/21/81. Genuinely new SSN; staff choose 'SSN changed' with no document.

| | Possible existing worker (strong match) |
|---|---|
| Reasons | Possible duplicate of an existing worker |
| Worker record | Creates a new worker |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: Possible duplicate of an existing worker. |
| Employer sees | Possible existing worker; note: none; workers offered: Bernard Nodoc; options: none |
| Decision before Process | ssn_changed by staff (now Scenario B: genuinely changed SSN): Posts to Bernard Nodoc; Adds Reported SSN ending 6662 as an alternate ID |
| Action | B without a document: HTTP 200 |
| Review item after Process | Scenario B: genuinely changed SSN → staff: confirm-ssn keep_actual (HTTP 200) |

### Row 5: Scenario C: ITIN

File: Isabel Itin, SSN ending 1234, DOB 12/12/92. ITIN, nobody on file: new worker with no actual SSN.

| | Scenario C: invalid tax ID |
|---|---|
| Reasons | Worker has no valid SSN |
| Worker record | Creates a new worker with no actual SSN; Adds Alternate tax ID ending 1234 |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: Worker has no valid SSN. |
| Employer sees | Scenario C: invalid tax ID; note: none; workers offered: none; options: none |
| Review item after Process | Scenario C: invalid tax ID → staff: confirm (HTTP 200) |

### Row 6: Scenario C: all zeros, name/DOB match

File: Zelda Zeros, SSN ending 0000, DOB 7/7/90. Placeholder SSN; attaches by name and DOB.

| | Scenario C: invalid tax ID (strong match) |
|---|---|
| Reasons | Worker has no valid SSN |
| Worker record | Posts to Zelda Zeros |
| Hours | 100 hours for Nov 2026 go to Zelda Zeros |
| Benefits | Counts toward Zelda Zeros's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: Worker has no valid SSN. |
| Employer sees | Scenario C: invalid tax ID; note: We matched this row to an existing worker. The fund may follow up.; workers offered: Zelda Zeros; options: none |
| Review item after Process | Scenario C: invalid tax ID → staff: confirm (HTTP 200) |

### Row 7: Scenario C: invalid, no match

File: Nolan Nomatch, SSN ending 2222, DOB 3/13/93. Invalid SSN, nobody on file.

| | Scenario C: invalid tax ID |
|---|---|
| Reasons | Worker has no valid SSN |
| Worker record | Creates a new worker with no actual SSN; Adds Alternate tax ID ending 2222 |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: Worker has no valid SSN. |
| Employer sees | Scenario C: invalid tax ID; note: none; workers offered: none; options: none |
| Review item after Process | Scenario C: invalid tax ID → staff: confirm (HTTP 200) |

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
| Employer sees | Scenario D: name variation; note: We matched this row to an existing worker. The fund may follow up.; workers offered: Michael Alvarez; options: none |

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
| Employer sees | Scenario D: name variation; note: We matched this row to an existing worker. The fund may follow up.; workers offered: Maricruz Hernandez Murillo; options: none |

### Row 10: Scenario D: different name and DOB

File: Pat Other, SSN ending 1111, DOB 6/6/95. Same SSN as Dana Different, different name and DOB.

| | Scenario D: name variation (strong match) |
|---|---|
| Reasons | SSN belongs to someone with a different name and birth date |
| Worker record | Posts to Dana Different; Saves "Pat Other" as another name the worker is known by |
| Hours | 100 hours for Nov 2026 go to Dana Different |
| Benefits | Counts toward Dana Different's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: SSN belongs to someone with a different name and birth date. |
| Employer sees | Scenario D: name variation; note: We matched this row to an existing worker. The fund may follow up.; workers offered: Dana Different; options: none |
| Review item after Process | Scenario D: name variation → staff: not-same-person (HTTP 200) |

### Row 11: Strong match at another employer

File: Oscar Otherplace, SSN ending 3331, DOB 2/2/88. Same name and DOB as a worker reported only by the other employer.

| | Possible existing worker (strong match) |
|---|---|
| Reasons | Possible duplicate of an existing worker |
| Worker record | Creates a new worker |
| Hours | 100 hours for Nov 2026 go to a new worker |
| Benefits | Counts toward the new worker's eligibility for Feb 2027 |
| Employer balance | $600.00 billed now. Same as if this row had matched exactly. |
| Follow-up | Opens a Worker Identity Review item: Possible duplicate of an existing worker. |
| Employer sees | Possible existing worker; note: none; workers offered: none; options: none |
| Review item after Process | Possible duplicate → staff: confirm (HTTP 200) |

### Row 12: Control: exact match

File: Edna Exact, SSN ending 4441, DOB 4/4/83. Exact match; not flagged.

Not flagged: posted as an exact match.

## Employer total

The employer's ledger balance on the test employer's Health Fund account (October 2026 is the prior month seeded with the workers; November 2026 is this upload).

| Moment | October 2026 | November 2026 (this upload) | Total |
|---|---|---|---|
| Before the upload | $6,480.00 | $0.00 | $6,480.00 |
| After Process, before staff resolve the review items | $6,480.00 | $7,200.00 | $13,680.00 |
| After staff resolve the review items | $6,480.00 | $7,200.00 | $13,680.00 |

**The totals match.** No worker-dependent charge applied: the summary bar counts 0 worker-dependent rows, and development has only the hourly charge enabled (no ECHP configuration), so every row bills hours × rate whichever worker it goes to.

November 2026 ledger lines after the review items were resolved (memos name the worker the hours were first posted to; a later move leaves the charge exactly as posted):

- $600.00: BAO Hourly: Bernard Nodoc (***5552) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Bonnie Changed (***4441) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Dana Different (***1111) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Edna Exact (***4441) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Isabel Itin — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Maricruz Hernandez Murillo (***9991) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Michael Alvarez (***8881) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Mitchell McTester (***1112) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Nolan Nomatch — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Oscar Otherplace (***3331) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Rita Reversal (***2224) — 100 hrs @ $6/hr (November 2026)
- $600.00: BAO Hourly: Zelda Zeros (***7771) — 100 hrs @ $6/hr (November 2026)

## Worker records after everything was resolved

| Worker | DOB | Actual SSN | Alternate IDs | Aliases | Hours |
|---|---|---|---|---|---|
| Michael Alvarez | 1975-08-08 | ending 8881 | none | Alvarez Michael | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Bonnie Changed | 1979-05-05 | ending 4441 | Previous SSN ending 3331 | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Dana Different | 1970-01-01 | ending 1111 | none | Pat Other | 2026-10 120h (test employer) |
| Edna Exact | 1983-04-04 | ending 4441 | none | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Maricruz Hernandez murillo | 1985-09-09 | ending 9991 | none | Maricruz Murillo | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Isabel Itin | 1992-12-12 | none | Alternate tax ID ending 1234 | none | 2026-11 100h (test employer) |
| Mitchell Mctester | 1980-01-15 | ending 1112 | Incorrectly reported SSN ending 1113 | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Bernard Nodoc | 1981-06-21 | ending 5552 | Incorrectly reported SSN ending 6662 | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Nolan Nomatch | 1993-03-13 | none | Alternate tax ID ending 2222 | none | 2026-11 100h (test employer) |
| Pat Other | none | none | none | none | 2026-11 100h (test employer) |
| Oscar Otherplace | 1988-02-02 | ending 3331 | none | none | 2026-11 100h (test employer) |
| Oscar Otherplace | 1988-02-02 | ending 2221 | none | none | 2026-10 120h (other employer) |
| Rita Reversal | 1982-03-03 | ending 2223 | Incorrectly reported SSN ending 2224 | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |
| Zelda Zeros | 1990-07-07 | ending 7771 | none | none | 2026-10 120h (test employer); 2026-11 100h (test employer) |

## Employer-user view of the other-employer Strong match (row 11)

Signed in as the fixture employer user (dupwalk-employer@example.invalid), who reports only for the test employer. Oscar Otherplace is on file only through DUP WALKTHROUGH OTHER EMPLOYER.

- Label and reason shown: "Possible existing worker", "Possible duplicate of an existing worker".
- Panel: Creates a new worker; 100 hours for Nov 2026 go to a new worker; $600.00 billed now. Same as if this row had matched exactly.
- Workers offered: none (the other employer's worker is not named, and no name, SSN digits, Sirius ID or DOB of the match is shown).
- Options: none (only the fund can change this row).
- Other-employer match: name the other employer's worker by id: HTTP 500, "Only the fund can change how this row is matched".
- Opening the other employer's worker directly (`GET /api/workers/:id`): HTTP 403, "No access to this worker".

## Run log

- Seeded employer 2b3a3032-dfc2-4531-bae7-93a793152d65
- Upload mode set to post_and_flag; waiting 32s for the settings cache
- Employer created upload 746add01-d144-411e-87e7-3e6e3a9ec3ed
- Validate: {"valid":12,"invalid":0}
- Verify Workers ran; employer and staff views captured
- Staff: B with a document -> 200
- Staff: B without a document -> 200
- Employer tried to attach the other employer's worker -> 500 "Only the fund can change how this row is matched"
- Processed
- Staff review row 0 (Scenario A) confirm-ssn keep_actual -> 200
- Staff review row 1 (Scenario A reversed) confirm-ssn use_reported -> 200
- Staff review row 3 (Scenario B without a document) confirm-ssn keep_actual -> 200
- Staff review row 4 (Scenario C: ITIN) confirm -> 200
- Staff review row 5 (Scenario C: all zeros, name/DOB match) confirm -> 200
- Staff review row 6 (Scenario C: invalid, no match) confirm -> 200
- Staff review row 9 (Scenario D: different name and DOB) not-same-person -> 200
- Staff review row 10 (Strong match at another employer) confirm -> 200
- Upload mode restored to unset
