# Commands and safety record

No secret values were queried, printed or used for live requests. No application
was booted against shared infrastructure for security experiments. Synthetic
harnesses used loopback and fake storage only; there were no deliberate
production, vendor, database or paid API requests.

Initial commands:

- `git branch --show-current` — main.
- `git status --short` — clean initial source.
- `git rev-parse HEAD` — reviewed revision in REPORT.md.
- `git merge-base --is-ancestor <prerequisite-commit> HEAD` — all five passed.

Retention:

- `node docs/audits/security/2026-12-05-1fee327877ec/build-archive.mjs`
- Stage only the audit and explicit archive-protection changes, then commit.
- `node scripts/dev/check-security-audits.mjs --committed`
- `git archive HEAD docs/audits/security | tar -x -C <disposable-scratch-directory>`
- Compare all manifest hashes against extracted files.

## Scanners

Called `runDependencyAudit`, `runSastScan` and `runHoundDogScan` independently
with `Promise.allSettled`. The initial combined raw payload exceeded the notebook
memory limit; all three were repeated with local callback variables and immediate
normalized file writes. Retained outcomes: dependency succeeded (187 records),
static incomplete (zero returned results, not clean), privacy succeeded (51 leads).
No package upgrades or tool installations. Only OSV identity was supplied;
static/privacy engine versions were unavailable.

## Reconciliation and bounded validation

- `node docs/audits/security/2026-12-05-1fee327877ec/collect-evidence.mjs`
  reads pinned-source npm resolutions/manifests, not live configuration.
- `node --import tsx docs/audits/security/2026-12-05-1fee327877ec/evidence/boundary-probes.mts`
  passed assertions for the real CSV route, worker-view policy/projection,
  anonymous parser order, payment webhook admission, file isolation, vendor
  address/scheme refusal, actual SAML SDK correlation and tiny AdmZip expansion.
  No actual valid assertion, dangerous workbook or archive bomb.
- `npm test -- tests/auth/account-authority.test.ts tests/auth/browser-request-protection.test.ts tests/auth/session-cookie-policy.test.ts tests/server/file-inline-trust.test.ts tests/workers/worker-export.test.ts`
  passed five files / 91 cases in 18.18 seconds. No full suite or permanent tests.
- `npx tsc -p tsconfig.scripts.json --noEmit` passed before executing changed
  developer-check tooling.
- `node --check scripts/dev/check-security-audits.mjs` passed.
- `bash -n scripts/post-merge.sh` passed; full post-merge setup was not manually
  invoked because package installation/application bring-up was unnecessary.
- `node docs/audits/security/2026-12-05-1fee327877ec/evidence/verify-vite.mjs`
  checks real Vite fs-denial with extracted maintained deny patterns and the
  repository explicitly allowed. Returned 403 for the harmless retained probe.
  Uses its own scratch cache and disables dependency discovery.
- `python3 docs/audits/security/2026-12-05-1fee327877ec/evidence/verify-delivery.py`
  passed eight disposable Git positive/negative cases and six real no-network
  BuildKit COPY/local-export contexts with every maintained ignore variant.
  No Docker application image was built or run.

Manual searches and line-bounded reads traced the paths cited in REPORT.md and
coverage.md. The normalized evidence retains all scanner records, pinned lock
matches and the entire component-manifest inventory; a shell transcript is not
substituted for the report.

## Operational preview check

An initial unauthenticated screenshot encountered stale optimized dependencies.
The audit's standalone Vite probe was changed to use an isolated scratch cache.
The existing development workflow was restarted once to restore its optimization
cache and apply archive fs-denial. This was operational recovery, not an attack
or a security experiment. No live authenticated UI flow was tested.

The existing working-files gate also detected one previously unretained plain-text
project-request upload. It contained project instructions/previous task discussion,
not credentials or user records. The existing retain-uploads tool moved it into
tracked scratch/uploads with an intake checksum; no input was deleted.

## Final delivery

Final Git read-back, fresh extraction, full report bytes/SHA-256 and manifest
results are in `retention-verification.json`; that receipt is excluded from its
own hash cycle but must itself be an ordinary committed file. The lightweight
committed check runs before npm installation in automatic main post-merge setup.

No in-app help update: this task changes reports and archive safeguards only,
not application actions, permissions, screens or business behavior.
