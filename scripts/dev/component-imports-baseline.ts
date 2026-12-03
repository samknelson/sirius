/**
 * Shrink-only baseline for the `component-imports` architecture-lint rule
 * (scripts/dev/check-component-imports.ts): core files that still import an
 * optional component directly.
 *
 * Every entry came in with the bao-stg merge, where BAO code was merged in
 * place to be extracted into its own component later. That extraction moves
 * these files out of core and declares the dependency, and deletes the entry.
 * Do NOT add entries: new code reaches a component through the generated
 * registration modules, or lives inside the component that depends on it.
 *
 * Only one-off and migration scripts belong here. They are not part of any server or client build,
 * so a removed component cannot break a deployment through them.
 *
 * Key: `"<repo-relative core file> -> <component id>"`. Value: why it remains.
 * The rule fails when an entry no longer matches an import, so delete the
 * entry when the file moves or stops importing the component.
 */
export const COMPONENT_IMPORTS_BASELINE: Readonly<Record<string, string>> = {
  "scripts/s1-migration/load-relationships.ts -> worker.relations":
    "BAO S1 relationship loader; the S1 pipeline runs loaders by name from scripts/s1-migration, moves with the BAO extraction",
  "scripts/oneoffs/s1-relationship-endpoint-retarget-smoke.ts -> worker.relations":
    "BAO S1 relationship smoke one-off; moves with the BAO extraction",
  "scripts/oneoffs/bao-fmla-ledger-integration.ts -> sitespecific.gbhet.legal":
    "BAO one-off drives the BAO monthly hours wizard (GBHET Legal engine) and reads BAO tables that GBHET Legal cannot declare; moves with the BAO extraction",
  "scripts/oneoffs/bao-hours-upload-profile.ts -> sitespecific.gbhet.legal":
    "BAO one-off profiles the BAO monthly hours wizard (GBHET Legal engine) and reads BAO tables that GBHET Legal cannot declare; moves with the BAO extraction",
};
