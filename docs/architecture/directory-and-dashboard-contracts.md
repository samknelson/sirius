# Directory and dashboard contracts

**Audience:** directory/dashboard developers. **Update when:** search state,
selection, bulk updates, route ordering or widget authorization changes.
Maintained rules distilled from completed porting/smoke handoffs; not an
exhaustive endpoint inventory or proof of a live multi-role browser run.

## Worker and employer directories

- Worker Name/ID and Contact searches have separate pending/applied values.
  Apply (or Enter) commits both and resets pagination; sort changes are immediate.
  Within each field every whitespace term must match; its eligible columns are
  alternatives. The two fields are ANDed. Only list-enabled worker ID types
  participate in that search.
- Selection clears when the effective filter signature changes. Select-all and
  export must use the same population/authority semantics as the displayed list.
  Optional filters belong to their active owner; an unavailable saved criterion
  must not silently widen a population.
- Bulk employer edits distinguish omission (leave unchanged) from null (clear).
  Each record still needs server authorization; partial success must be reported
  rather than presented as an atomic all-record save.
- Literal `/api/employers/<word>` routes precede `/api/employers/:id`.
  A route's position is not its authorization. Staff directory management and
  entity-scoped read authority are separate decisions.

## Dashboard access and empty states

The manifest filters offers before mounting a widget; server content gates
remain authoritative. Component, policy and any-of declared client permissions
must be evaluated against the target in staff "view as" mode on every content
path, not just against the staff caller. Resolver-specific data ownership still
applies. A missing/forbidden answer must not become a broken or unauthorized card.
Use the shared `useDashboardContent` front door, not an arbitrary content URL.

Do not maintain a duplicate role/widget matrix: registered plugin declarations
are the current matrix. The retired smoke report was a source inspection, not
authenticated live role verification. Its historical observation of an expected
`my-shops` refusal does not promise that network requests never receive 403.
