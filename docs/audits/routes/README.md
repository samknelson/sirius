# Route consumer audits

**Audience:** route and architecture maintainers.
**Update trigger:** rerun after route registration or consumer mechanisms change.

These are historical source snapshots, not proof of runtime reachability or safe
deletion. External clients, bookmarks and deployment probes are not observable.

Run `npm run audit:routes` to retain a new dated Markdown report and JSON inventory.
Run `npm run lint -- route-consumers` for a read-only advisory scan. Scanner errors
fail the check; missing consumers do not.

## Snapshots

<!-- snapshots -->

- [2026-12-05 — adea8c717aab](2026-12-05-adea8c717aab/REPORT.md) · [Inventory](2026-12-05-adea8c717aab/inventory.json)
