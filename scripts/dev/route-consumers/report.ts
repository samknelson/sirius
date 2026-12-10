import type { Audit, Route } from "./analyze";

export interface Metadata {
  date: string; revision: string; sourceDigest: string;
  workingTreeChanges: string[]; scannerSources: { file: string; sha256: string }[];
}
const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ").replaceAll("<", "&lt;");
function table(routes: Route[], audit: Audit): string {
  if (!routes.length) return "_None detected._\n";
  const rows = routes.map(r => [
    `${r.kind} ${r.method ?? "PAGE"} \`${r.path ?? `UNRESOLVED: ${r.pathExpression}`}\``,
    `\`${r.file}:${r.line}\``,
    `${r.registration}; ${r.registrationReason}; evidence: ${r.registrationEvidence.map(e => `${e.file}:${e.line}`).join(", ") || "none"}`,
    `${r.classification}; ${r.confidence} confidence in source classification, NOT deletion safety`,
    r.consumers.length ? r.consumers.map(c => { const e = audit.consumers[c.id]; return `${c.match} ${e.sink} ${e.file}:${e.line}`; }).join("; ")
      : r.secondaryReferences.length ? `${r.secondaryReferences.length} secondary references: ${r.secondaryReferences.slice(0, 3).map(e => `${e.file}:${e.line}`).join(", ")} (all in inventory)`
        : "No matching modeled request/navigation sink or secondary reference",
    r.externalEvidence.map(e => `${e.reason} (${e.file}:${e.line})`).join("; ") || "External callers/bookmarks cannot be ruled out",
  ].map(cell));
  return "| Route | Declaration | Registration evidence | Finding | Consumer search evidence | External caveat |\n| --- | --- | --- | --- | --- | --- |\n" +
    rows.map(r => `| ${r.join(" | ")} |`).join("\n") + "\n";
}
export function renderReport(audit: Audit, meta: Metadata): string {
  const group = (c: Route["classification"]) => audit.routes.filter(r => r.classification === c);
  return `# Route declaration and consumer audit

Date: ${meta.date}. Source revision: \`${meta.revision}\`.
Source digest (sorted file/hash inventory): \`${meta.sourceDigest}\`.

**Audience:** maintainers considering route ownership or usage investigation.
**This is not a safe-deletion decision.** No route, permission or application behavior
was changed. No traffic, production logs, remote services, secrets or database were read.

## Snapshot and command

Run \`npm run audit:routes\` to save a new dated report and companion
\`inventory.json\`. Earlier snapshots are never overwritten. Run
\`npm run lint -- route-consumers\` for a read-only, bounded advisory summary.
Candidates do not fail lint; scanner/parse/filesystem errors do.

Revision identifies the parent checkout, not a claim that the working tree was
clean. Included source changes at scan time:
${meta.workingTreeChanges.length ? meta.workingTreeChanges.map(p => `- \`${p}\``).join("\n") : "- None in scanned sources or scanner files."}

Physical source, including untracked/ignored installed component source, is
enumerated independently of generated lists. Generated registrations corroborate
manifest declarations, never define the inventory's scope. Files deleted from this
checkout and optional components not installed here cannot be assessed. Runtime
enabled-state, service-role gates, auth and permissions are not evaluated.
The audit's own output directory and scanner fixtures are excluded from consumer
evidence to prevent self-consumption. Scanner implementation hashes and every
scanned source hash are retained. Concurrent source/HEAD changes abort generation.

## Reconciled counts

- ${audit.summary.total} production route rows: ${JSON.stringify(audit.summary.kind)}.
- Consumer classifications (mutually exclusive): ${JSON.stringify(audit.summary.classification)}.
- Registration statuses (independent axis): ${JSON.stringify(audit.summary.registration)}.
- ${audit.summary.files} files read; ${audit.summary.codeFiles} code files parsed;
  ${audit.components.length} physical component manifests.
- ${audit.summary.consumers} recognized request/navigation observations (includes
  secondary scopes); ${audit.summary.unresolvedConsumers} unresolved/non-local sink targets.
- ${audit.summary.excluded} excluded middleware/fallback/fixture observations;
  ${audit.summary.unresolvedSurfaces} unresolved framework observations;
  ${audit.summary.pluginOperationDeclarations} web-service operation collections.
- ${audit.resolutionGaps.length} bounded-resolution limit observations, retained
  individually in \`resolutionGaps\` (not silently treated as complete resolution).

Every row, including consumed, unmounted and unresolved declarations, is in
\`inventory.json.routes\`. Consumer IDs index \`inventory.json.consumers\`.
Classifications sum to total, as do registration and kind counts. No row is
removed because its family looks public or dynamically generated.

## Method and confidence

TypeScript's installed parser reads syntax only; no executable application modules
are imported. Express HTTP verbs, computed finite verbs, chained \`route(path)\`,
mounted Router prefixes, file-local/imported/re-exported constants, finite for-of
path arrays, templates and trivial single-return helpers are modeled. Constant
argument alternatives from syntactic function calls are bounded (32 alternatives;
expression depth 10, import resolution 8). Unknown interpolation is \`{?}\`, not an
invented concrete segment. Correlated conditions and loop bodies are conservative
alternatives, not an exhaustive execution simulation.

Registration follows resolved function calls from server boot entry points and
physical startup manifest route hooks with a modeled host invocation (depth 12),
preserving call-site evidence.
Stored callbacks, provider class dispatch, disconnected call chains and unmounted
routers remain unresolved. "Unmounted" means no modeled root invocation, not proof
of unreachable code. "Mounted" means a syntactic registration chain, not that a
deployment exposes the route. Wouter main switch declarations and physical
manifest browser contributions are included; nested non-main switches remain
unresolved. Generic contribution projections and no-path fallbacks are excluded
with evidence instead of duplicated.

Consumers are actual \`apiRequest(method,url)\`, \`fetch\`, default-query-function
query keys at query execution sinks, JSX links/forms/downloads, navigation calls,
redirects and registry/tab/menu destinations, including \`hrefTemplate\` tab offers.
One bounded request-wrapper hop follows a parameter into fetch/apiRequest,
including injectable transports defaulting to fetch. Query invalidation keys and unrelated
runtime strings do not prove consumption. \`serializeQueryKey\` joins path segments,
but treats a second object as query parameters. An opaque second value preserves
both object-query and path-segment possibilities; neither proves an exact match.
A supplied custom queryFn prevents
its key from proving a default GET. Simple helper composition is bounded. Registry
destinations are offers, not proof someone clicked them. Server-generated registry
links are offers too. Callback/helper invocation reachability is not proven for
consumers, so even exact evidence is evidence of a source consumer, not live usage.

HTTP verbs must agree (ALL accepts a verb; unknown methods only support possible
matches). Segment counts and static anchors must agree. Parameters/templates
produce possible matches, not exact claims about concrete dispatch. Broad
wildcards never prove consumption of their descendants. Literal test/tool/docs
mentions and recognized secondary sinks are separate; declarations are not
runtime consumers. Secondary literal mentions are bounded textual evidence and
can include examples or test declarations, not executable use.

High confidence is reserved for exact source-sink evidence with modeled
registration. Medium means a concrete source finding still requires ownership
review; low marks unresolved/dynamic cases. No confidence value measures whether
deletion is safe. External entry classification has declaration/contract evidence,
but is not proof of a configured external client or actual traffic.

## No identifiable consumer candidates

All concrete no-consumer rows appear here, including unmounted declarations.
Search covered the modeled sinks repository-wide; the companion source hashes
pin that search. Before any deletion, inspect the handler and registration chain,
search its stable path segments and operation names, identify the owner, and get
authorized verification of external clients, integrations, deployment probes and
bookmarks. This audit authorizes none of those external investigations.

${table(group("no-consumer"), audit)}
## Test, tool or documentation references only

These are also no-production-consumer candidates, not consumed routes.
Full secondary evidence is retained in JSON.

${table(group("secondary-only"), audit)}
## External entry points without a modeled repository consumer

Known external contracts are separated, not blanket-suppressed as used.

${table(group("external-entry"), audit)}
## Unresolved and dynamic routes without a modeled consumer

These are not clean results. Inspect registration, callback, configuration and
helper composition before interpreting the missing match.

${table(group("unresolved"), audit)}
## Unresolved registration or dynamic declarations with consumer evidence

These rows may have a matching source consumer, but that does not establish their
registration or complete path. They remain on the unresolved registration axis.

${table(audit.routes.filter(r => r.consumers.length && (r.registration === "unresolved" || r.dynamic || !r.path)), audit)}
## Unmounted declarations (independent registration axis)

${table(audit.routes.filter(r => r.registration === "unmounted"), audit)}
## Coverage gaps and excluded surfaces

- Static analysis does not observe external clients, browser bookmarks, identity
  provider settings, deployment probes, vendor dashboards or runtime plugin data.
- Arbitrary object aliasing, destructured router aliases, nested router factories,
  higher-order callbacks, variable mutations, multi-hop request wrappers other than those
  modeled, data-driven loops and full render reachability are not whole-program
  analyzed. Unsupported sink targets remain in \`unresolvedConsumers\`. Syntax
  candidates, vocabulary-prefiltered sources and lazy resolver reads are listed
  separately in \`coverage\`; a prefilter exclusion is not a clean-route claim.
- Oneoff plugin GET registrars are inventoried but their availability is unresolved.
  The generic oneoff callback itself has an unresolved path; neither is dropped.
- Web-service operation declarations are retained in \`pluginOperations\`; the
  dispatch URL is config/alias-driven. These are not independently mounted literal
  Express endpoints and must not be treated as an exhaustive list of public URLs.
- Middleware, SPA fallbacks and test/tool route fixtures are in \`excluded\`.
  Opaque \`use(factory())\` middleware may conceal a router; these exclusions are
  coverage warnings, not assertions of no routes. Generated duplicate code is
  searched only as secondary evidence, not a production declaration source.
- Regex/optional/wildcard Express patterns, nested Wouter bases and conditional
  configuration paths need manual review. Templates can substitute slashes;
  segment matching is deliberately bounded and may miss such consumers.
- Textual secondary matching is not an exhaustive documentation search for
  constructed/escaped URLs. Unknown/non-local sink observations are retained even
  when irrelevant to this application's routes.

See [verification and manual review notes](../IMPLEMENTATION-NOTES.md) for the
measured scan cost, focused fixtures and manual repository searches. Those notes
describe this implementation's review, not automatic proof for future snapshots.
`;
}
