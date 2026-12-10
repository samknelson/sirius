/**
 * Shrink-only baseline for the `component-imports` architecture-lint rule
 * (scripts/dev/check-component-imports.ts): core files that still import an
 * optional component directly.
 *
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
export const COMPONENT_IMPORTS_BASELINE: Readonly<Record<string, string>> = {};
