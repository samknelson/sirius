# Standalone design sandbox removal verification

Verified on 2026-12-04.

## Removal and isolation

- Deleted the complete root `artifacts/` directory, including standalone source,
  generated component discovery, screenshot, dependency manifests and local caches.
- Deleting its artifact registration removed the managed Component Preview Server
  workflow. No sandbox files were relocated.
- Removed only local port 23636 / external port 3002 from `.replit`. Existing
  local ports 5000, 5191 and 24678 remain configured.
- Updated the help coverage audit to describe the design explorations as removed,
  without changing its historical findings.
- Reference checks found no main-application imports, build scripts or remaining
  preview configuration requiring the sandbox. Historical audit mentions,
  generic negative-route help tests and watcher exclusions were preserved.
- Production coverage cards, benefit history and monthly history were not changed.

## Verification

- `npm run build`: passed, including the production client and server bundles.
- `git diff --check -- .replit docs/in-app-help-coverage-audit.md artifacts`: passed.
- Parsed `.replit` as TOML and asserted the remaining port mappings: passed.
- Restarted the main application workflow successfully.
- Requested `/dashboard` through the workspace preview domain: HTTP 200.
- Browser screenshot of `/dashboard`: rendered the ordinary sign-in screen for
  an anonymous visitor. The signed-in dashboard UI was not verified; authentication
  was left unchanged.
- The platform reported removal of the sandbox artifact and its managed workflow.

## Unrelated verification observations

- Vite warned that extensionless configuration imports will not work with its
  planned future native configuration loader.
- Server bundling reported optional generated component-metadata imports with
  no matching export. The build still succeeded.
- The local screenshot browser reported a Vite HMR connection refusal because
  the configured HTTPS websocket targets port 443 on the screenshot's loopback
  origin. It also reported anonymous 401s and two 404s. The sign-in screen still
  rendered. These observations are not evidence that the removed preview is
  required by the main application.
- Unrelated workspace changes already present before this removal were preserved.

No permanent regression tests were added for this one-time removal.
