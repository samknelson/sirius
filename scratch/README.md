# Retained working files

This is the **one working-material directory** for reports, audits, uploads,
screenshots, verification evidence, exports, diagnostic notes and ad-hoc scripts.
`docs/` stays in place for existing maintained documentation.

## Retain the actual files

- Working files here are **tracked by Git by default**. Write reports as work
  proceeds, then review and commit their actual contents and supporting evidence.
- Isolated task application transfers committed files, not ignored disk contents
  or Library metadata. Before expensive review work, commit a starter report and
  read it back from Git. Checkpoint meaningful findings along the way.
- Before completing a report, read its full committed contents, verify its
  evidence/checksum manifest in a fresh Git extraction, and list any missing or
  excluded material explicitly. After task application, verify the files in main.
- Use `scratch/<topic>/`; keep existing review paths. Do not overwrite old
  reports. Do not create another root directory for temporary work without
  explicit owner approval.
- Replit may create `attached_assets/` for new uploads. Run
  `npx tsx scripts/tools/retain-uploads.ts` to move completed uploads here, review
  them for credentials/private records, then stage the retained files.

## Safety boundaries

Never import application code/assets from here. Never put actual credentials,
session cookies, signed links or private-record dumps into Git. Narrow local
exceptions are listed in `.gitignore` and the consolidation inventory; those
files are **not retained by checkpoints**. A scan finding can be retained without
including the secret or private record that demonstrated it.

Dependencies, repository internals, disposable compiler caches and large
reproducible build bundles are not reports and remain excluded. Keep disposable
tooling under `scratch/.cache/`, not another root directory.

All of scratch is excluded from Replit publishing, Docker contexts and Vite file
serving. `scratch/.dockerignore` protects builds whose context root is scratch;
it is **not inherited** by a parent context. Every effective Docker-specific
ignore file must also exclude `/scratch/`.

See `consolidation/migration.json` and `consolidation/REPORT.md` for migration
checks, retained files, explicit exceptions and the still-missing old assessment.
