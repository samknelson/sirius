# Commands and safety record

No environment-secret values were read. No application was booted against shared
infrastructure. No production, vendor, database or paid API requests were made.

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

Scanner and manual validation commands will be appended as work progresses.
