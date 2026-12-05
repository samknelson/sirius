# Worker SSN disclosure remediation

The retained security assessment has not been edited.

## Delivered boundary

- Worker detail, create, update, patch, and ordinary listing responses return no
  saved SSN digits. Record DTOs expose only a fixed saved-value placeholder or
  null; detail-list DTOs omit SSN altogether.
- All worker CSV request variants omit the SSN column. Export contributors also
  receive a record without the SSN or internal profile blob.
- Existing worker.view, worker.edit, list, staff, and SSN-search authorization
  remain unchanged. Search access is not disclosure authority, including for
  administrators.
- Internal storage reads still retain SSNs for identity and reconciliation.
- The editor never prefills saved digits. An unchanged placeholder is a no-op;
  replacing or explicitly clearing it uses the existing authorized save path.
- No new full-number workflow has been added.

## Verification

- `npm run check`: passed.
- `npx tsx scripts/dev/lint.ts`: all 20 rules passed.
- Four focused worker suites passed, 42 tests total.
- The new in-process privacy suite exercises the registered detail and export
  handlers without sockets or a database, with actual worker view/mine/edit
  policies, a synthetic component grant, and an invalid synthetic SSA number.
  Anonymous, read-only, staff-only, own-worker, other-worker, component-specific,
  admin, and search-only contexts are covered. GET and POST (full, last-four,
  and invalid blank filter) exports are covered.
- Actual anonymous requests through the development proxy were refused:
  synthetic worker detail 403, worker list/detail-list/export 401.
- Application restarted and reached fully initialized status.
- Preview screenshot rendered the sign-in page. Signed-in worker UI and Help
  dialogs were **not** visually verified; source and focused handler/policy/help
  checks were used instead. No production identities or records were used.

## In-app help

- `system:worker-directory`, `/workers`: explains search-only access and omitted
  CSV SSNs.
- `system:worker-identity`, existing identity-tab paths including
  `/workers/%/ids`: explains the presence-only indicator, unchanged mask,
  replacement, explicit clearing, cancellation, and retained Alternate Tax IDs.
- Stable IDs and registration were preserved; no local help rows were changed.
  Focused checks verified intended path matching, unrelated-page exclusion, and
  survival of the authored HTML under the shared rich-document sanitizer.
