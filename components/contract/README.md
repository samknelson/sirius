# Contract Management

Contract is discovered from this directory. It is not core-registered and has
no mandatory core forwarding modules.

## Ownership and stable identities

This owner contains contract/article/section schema, logged storage, HTTP routes,
lazy browser pages/layout, tabs and their base policy, configuration navigation,
metadata and record-go participation, consolidated log resolution, built-in
help, the historical component migration and the PDF import tool.

The component ID is `contract`. Schema version **1**, component migration
**1 / create_contract_tables**, table names, IDs, cascading parent relationships,
`/contracts`, `/contract/...` and `/api/contracts/...` remain unchanged.
The migration was already discovered before extraction; it retains component
scope and is now discovered by this manifest. No Contract-specific global
migration was discovered in the merged inventory.

Contract Chat, grievance linking and BAO are consumers with declared Contract
prerequisites. Base Contract does not import those consumers. In particular,
chat providers, linked grievance sections and BAO business behavior stay with
their own owners. Retained extension JSON is not rewritten by extraction.

## Registration boundaries

- `server/startup.ts` registers the existing staff tab policy and the
  `logs.resolve-host` implementation before alter registration closes.
- The retained log endpoint resolves optional host families through that hook
  and still enforces the returned policy itself. Storage continues stamping
  article/section activity with its owning Contract ID before deletion, so
  deleting an article cannot erase its section history from the log rollup.
- Metadata is a static manifest declaration, including while disabled; the
  `contracts` record-go mapping retains its staff policy and component gate.
- Browser routes load their authenticated/configuration wrappers lazily.
  Navigation aliases are collected at lookup time, not during the circular
  navigation/contribution module initialization.

## Help

`system:contracts-articles` retains its supported list, record, article editor,
outline, full-text and log routes. The owner contributes the existing
`system:rich-editor-formatting` guide's article-edit path. Both use the existing
system-help sanitization boundary. Disabling/removing the owner withdraws these
offers; local database-authored help is neither rewritten nor deleted.

## PDF import tool

From the repository root:

```sh
npx tsx components/contract/scripts/oneoffs/import-contracts-from-pdf.ts WHITSETT.pdf NSTEC.pdf
```

From this component directory:

```sh
npx tsx scripts/oneoffs/import-contracts-from-pdf.ts WHITSETT.pdf NSTEC.pdf
```

Input paths remain relative to the caller's working directory. Install the
`pdftotext` executable in the operator environment. This is the existing,
format-specific Whitsett/NSTEC parser, not a general PDF importer.

**Before running:** the tool enables Contract if necessary, deletes an existing
contract with the same name (cascading articles/sections), then inserts new
records. It is not an in-place edit and does not preserve those record IDs.
Existing grievance references can refuse the deletion. Use approved source
files, inspect existing links and retain a backup; extraction does not change
this historical behavior. Do not run it merely as a connectivity check.

## Removing and restoring

Stop the app, remove Contract and its declaration-derived reverse-dependency
closure, discover, rebuild and restart. Never delete retained tables or change
saved flags to simulate source omission. Exact historical table ownership in
the host recognizes first-omission upgrades which never recorded optional
ownership/schema state. Reinstallation uses the same component and migration
identities; it does not replay completed migrations.

See [verification and limitations](docs/extraction-verification.md) for installed,
Contract-only and cumulative Bulk/Card Check/Contract evidence.
