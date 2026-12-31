# Optional component registration

Optional components may export a `register` hook from their manifest's `startup`
module. It runs before permissions initialization and `alterHooks.close()`, so
their alters participate in the same closure and catalog as core
components. See [optional components](optional-components.md) for discovery,
build and retained-schema rules.

# Component alter hooks

**Audience:** framework/component developers. **Update when:** hook declaration,
registration, closure, invocation or catalog projection changes. Maintained contract.

## Worker query and retained-host extensions

`workers.query.normalize` runs before worker list, count, ID-selection and CSV
reads. A contributor returns only its normalized fields, or a user-correctable
error before headers or database reads. Off or absent contributors inspect no
inputs. The browser uses the existing generated browser-contribution collection
for the same pure normalization; it does not create another registry or alter
registration lifecycle.

`workers.query.predicates` appends parameterized, correlated conditions to the
single shared population. `workers.query.columns` supplies selected-row
projections; neither may multiply workers or change authorization/pagination.

`workers.export.plan` adds owned CSV columns and selected-row query inputs.
The host keeps SSN permission checks, core query fields, cursor, streaming and
escaping authoritative. Contributors format supplied records only; disabled or
absent contributors add no column and execute no formatter.

`policy.clone-effects` executes owned subsidiary copies inside the policy clone's
transaction. `employers.counts` enriches the counts response using that request's
employer selection. Their host computations remain authoritative and their
contributors participate only while enabled.

An alter hook lets a core function compute a value, then pass it through
component-owned replacement functions. It is not an event bus, a plugin kind,
persisted configuration, or a grant-only authorization dispatcher.

## Declare, invoke, register

Declare beside the function that owns the result (shared code must not import
server implementations):

```ts
import { alterHooks } from "@shared/alter";

export const summaryHook = alterHooks.declare<
  string,
  { readonly recordId: string },
  { purpose: string }
>({
  id: "record.summary",
  description: "Alter a calculated record summary",
  semantics: "Return replacement text; do not mutate the context or write records.",
});

export async function summarize(recordId: string): Promise<string> {
  const calculated = "Summary";
  return alterHooks.run(summaryHook, calculated, { recordId });
}
```

In the owning component's server module, import that handle and register:

```ts
import { alterHooks } from "@shared/alter";
import { summaryHook } from "./summary"; // use the declaration's actual path

export function registerSummaryAlter(): void {
  alterHooks.register(summaryHook, {
    id: "example.record-summary",
    component: "example",
    priority: 10,
    description: "Append the scheduling summary",
    metadata: { purpose: "Explain the scheduling context" },
    async alter(previous, context) {
      return `${previous} (${context.recordId})`;
    },
  });
}
```

This is an example, not a second production consumer. Value, context and metadata
types are inferred from the hook handle at invocation and registration. Types
belong to the declaring core feature; core never imports optional component
types. Metadata is required (use `{}` when none is needed), plain finite JSON,
copied and deeply frozen at registration. It describes code, never requests.

## Hooks from a component that may be absent

A component that only _uses_ another (`optionalReferences`, not
`dependsOnComponents`) must not import its declaration: removing that source
would break the build. It calls `alterHooks.registerByName(hookId, …)`, which
does nothing when no such hook is declared. The declaration must be loaded
before `startup.register` runs. There is no type check across the two, so the
declaring side validates what it gets back.

## Lifecycle and ownership

Call each component registration function **unconditionally** from
`server/app-init.ts`, before `alterHooks.close(...)`. Do not condition registration
on enablement, schema existence, service role or maintenance mode. Registration
must not read tables. Component code owns its callback, requirements description
and optional-table queries. The comm entity loader remains core-owned.

Startup closes the registry with injected capabilities: `isKnown` validates
every owner against the component definitions; `isEnabled` is checked immediately
before **each asynchronous callback invocation**, and synchronous hooks require
`isEnabledSync` at the same boundary. Shared code imports no server services.
Disabled implementations are not called and cannot touch optional tables.
Toggling a component changes execution without re-registering anything.
This follows the existing component-state consistency boundary; it is not a new
transactional lock against a simultaneous component disable.

Duplicate hook/callback IDs, unknown hook handles, invalid identity/description,
nonfinite priorities, non-functions and non-JSON metadata are rejected at
registration. Unknown owners fail at closure. Running before closure or
registering after closure throws. Registrations and their metadata cannot change
after startup. Browser bundles can load shared declarations but cannot perform
server authorization: they have no closed server registry or server callbacks.

To add the next hook: declare beside its owner, invoke at the chosen boundary,
register implementations in their component modules, and wire those modules
before the existing closure. Do not create a new setter, registry, dispatcher,
catalog declaration or endpoint.

## Execution, context and errors

Priority is ascending. Equal priorities use ascending callback ID in JavaScript
code-point order (not locale or import order). Each callback is awaited before the
next starts and receives the previous replacement. No applicable callbacks
returns the original value, including object identity. Both sync and async
callbacks work. A replacement can grant, deny, transform or remove content as the
declaring hook's documented contract permits.

Treat the context as immutable, including nested values, and return a replacement
rather than mutating the prior value. `Readonly<Context>` prevents top-level
assignment but is not a sandbox or deep runtime freeze: capabilities may contain
live objects that cannot safely be frozen. Authorization callbacks must be
read-only and must not write, send notifications, or perform other side effects.

An availability check or callback failure aborts the chain and throws
`AlterExecutionError` with safe hook/callback IDs. No intermediate value is
returned; the original exception and request values are not attached. The
consumer owns its failure policy: propagate for ordinary computations, or catch
and deny for authorization. Do not silently recover by granting from an earlier
callback. Log the safe identity at the consuming boundary.

`auth.sign-in.history-decision` is deliberately different from authorization.
Core authentication has already established the session; optional history may
capture/classify the immutable private observation and return decisions only.
Core catches availability/callback failures, discards all intermediate results,
and continues generic sign-in event delivery with null history decisions.
Only an explicit successful `restored-session` classification suppresses that
event. Neither the hook context nor arbitrary callback errors are published or
projected in catalogs. The history component registers its implementation through
`startup.register` before closure; registration itself reads no history tables.

`comm.view` validates the ID first, calculates the existing broad read grant,
then runs the hook. A relationship-based implementation leaves grants unchanged, verifies the
communication exists, obtains stored links and loads fresh parent records before
delegating parent access. Caller-supplied parent data is never used. This retains
immediate relationship/permission revocation, missing-record behavior, effective
user handling and the existing read/write distinction. The policy keeps
`skipCache` and `noAdminBypass`. Its requirements are composed from typed callback
metadata; this is documentation, not a second execution hook.

### Validated policy request inputs

`policyRequestInputsHook` is declared beside the policy evaluation endpoint.
An owner claims extra query keys only for its exact policy and returns validated
scalar values under those supplied keys. Every unclaimed key, invalid value,
reserved identity key or collision with server-loaded entity fields is refused.
The hook cannot replace the server-selected user, resource identity or records.
It runs with the existing component enablement checks.

### Menu trees before authorization

`menuTreeHook` is declared beside asynchronous menu resolution. It receives the
selected plugin's tree and ID before gate evaluation. Contributions may extend
existing parent gates here; additive nodes still use menu contributions.
Execution is asynchronous. A menu gate controls discovery only and never grants
access to a destination's routes or data.

## Catalog projection

After closing alter registration, startup registers two ordinary admin-gated
catalogs, before catalog registration closes. The generic Catalogs screens need
no new routes or UI:

- **Alter Hooks** (`alter-hooks`) lists every declared hook, even with zero
  callbacks. Entries use the plain hook id and retain the description, semantics,
  ordering, execution and error notes.
- **Alter Hook Implementations** (`alter-hook-implementations`) lists callbacks
  by plain callback id, ordered by hook id, then execution order within each hook
  (ascending priority, then callback id in code-point order). Each entry carries
  its owning component and description, with hook id, priority and frozen JSON
  metadata in detail.

Both derive their entries on read from the alter registry. Disabled
implementations are filtered by the existing catalog reader; never embed them
in unfiltered hook detail. No functions, live contexts or runtime results are
projected, and neither catalog needs a `type` discriminator.

The source set is frozen before the catalog's version becomes final. Component
changes use the existing catalog component revision. This does not change caching
for other executable-registry catalogs.

## Scope

Production hooks include communication viewing, `tabs.visibility` (hide an
authorized tab) and `tabs.entity-policy` (the base access policy for an entity
type's tab batch check; answer only for entity types the component owns). Facts
that must hold while a component is disabled — record-history exclusions, record
"go" access, notes/files context tables — are manifest/metadata/registration
data, not hooks, because hooks skip disabled components. This is an
incremental extraction boundary, not physical component packaging, build-time
discovery, deployment profiles, a general lifecycle framework, or editable
priority/configuration. Existing plugin, event and catalog frameworks keep their
own responsibilities.

## Webclient vendor connection fields

`wc-vendors.config-fields` (synchronous) lets a component define extra settings for vendors it picks by plugin id or
offered operation. A contributor returns a namespace and field definitions only. The webclient vendor kind shows them
on the connection form, checks type and limits on save, stores them at `data.<namespace>.<name>` and reads them back.
All are optional. Saved values remain while the contributor is off.

## Worker-owned participation in retained hosts

These hooks are declared by the host producing the value. Component startups
register implementations unconditionally, before the hook registry closes;
normal component availability determines execution. Registration does not
query optional tables.

| Hook | Value and context | Default and refusal | Database contract |
| --- | --- | --- | --- |
| `trust.relationships.resolve` | Nullable relationship facts; discriminated pair, ID-list or subscriber context | Null means authority unavailable, distinct from an empty result. Dependent validation refuses before no-rules shortcuts. | Read-only, caller transaction. ID hydration is batched; the owner preserves pair direction and active-date semantics. |
| `record-go.resolve` | Nullable resolved destination and parent; known metadata context and record ID | Missing/unknown contexts and hook errors refuse. Owner must use one parent snapshot for both authorization and navigation. | Read-only lookup; no credential minting or identity fallback. |
| `employer.view.extend` | Boolean grant after the retained employer-view policy denies | False; removing stewardship never removes core staff/employer grants. | Read-only assignment check, caller transaction. |
| `events.participant-worker-facts` | Typed participant facts, including stewardship, for a worker | No optional facts. Not an independent authorization grant. | Read-only, caller transaction. |
| `cardcheck.organizing.stewards` | Optional typed steward rows for the BTU-owned Organizing report (stable legacy hook ID) | Empty optional report section; execution errors propagate rather than masquerading as an empty report. | BTU declares and invokes the hook inside its read-only query boundary; Worker Steward supplies its batched query when enabled. Organizing requires BTU and Card Check, not Worker Steward. |

Retained metadata exclusions and record-navigation access declarations remain
static contributions, not enabled-only hooks. Synchronous dispatch eligibility
continues to use its existing plugin framework.

## Synchronous host boundaries

Declare `declareSync<Value, Context, Metadata>()`, register with `registerSync`,
and invoke with `runSync` only for genuinely synchronous hosts. The same registry,
ordering, closure, JSON metadata, safe error and catalog rules apply. Closure
requires an injected `isEnabledSync`; it uses the normal component cache and is
checked immediately before each callback. A promise returned by an untyped
implementation is refused with a safe `AlterExecutionError`, including when the
async entrypoint is used; rejected promises are consumed without leaking their
errors. Do not schedule asynchronous side effects in synchronous observers.

Private authentication observations are not authorization hooks. Their host
catches failures and ignores results, preserving authentication and role
decisions. Contexts, raw payloads and errors never appear in catalogs or on the
event bus. Cleanup-default composition changes suggestions only; explicit
persisted policies remain authoritative.

## Coverage source criteria

`coverage.source-classification` synchronously offers
`{ cobraEmployerSiriusIds: [] }`. Enabled owners may contribute exact,
case-sensitive employer Sirius IDs. The host validates and snapshots the
criteria on read; no contribution means no special source classification.
Coverage derivation receives the snapshot as data, and EDI source-comparison
SQL uses the same criteria with bound parameters. An empty list compiles to
`false`, never an empty `IN ()` expression. Classification does not grant
eligibility, change stored coverage, or authorize an action.

### Worker evidence and selected relationship populations

`worker.evidence-changed` runs at the host's existing transactional worker
hours/status callback boundary. Scan invalidates its own queue on that same
connection. The callback must not commit, escape the transaction or clear
another owner's data.

`worker.relationship-owners.query` accepts a trusted bounded SQL SELECT of
relation IDs and returns a SQL SELECT with one `id` column for owning workers.
Relationships supplies the join. Null explicitly means authority unavailable;
Scan probes whether retained dependent coverage needs it before refusing.
The result stays inside the original SQL population/filter computation.

### Benefit decision evidence

`trust-benefits.coverage-decision-evidence` supplies newest-first, bounded
decision projections for requested workers and optional calendar-period bounds.
The producer must honor a supplied read-only executor and timeout, otherwise
use the caller's ambient transaction. Unrelated people and full scan payloads
must not cross this boundary.

`trust-benefits.termination-replay-evidence` replays saved per-person/source
snapshots for maintained benefit endings. Null means unavailable and MUST
refuse replacement rather than clear saved history. Previous-month coverage is
read from the saved snapshot, never inferred from today's coverage.

### One-off message scopes

`comm.compose-scope` resolves only a scope the retained compose host does not
handle. Providers contributes its provider-contact scope; source removal or
disabling Providers leaves it unavailable without loading a record.

The host keeps its staff gate, the named record's preview authorization and
the derived addressee's contact authorization. A contribution supplies the
record kind, declared root and contact-ID projection; it cannot supply an
arbitrary recipient or replace a retained worker/employer scope. The owner
registers the same stable token context and ordered roots used by authoring,
preview and final rendering. Existing context IDs and stored templates do not
change.

### Ledger party names

`ledger.entity-names` supplies pure SQL projections for component-owned parties.
Each type/ID must resolve to at most one row, with its display and reference
names; duplicate declared types refuse rather than multiply financial rows.
Providers preserves the historical type spellings for each host operation.

Ledger retains account and reference constraints, name filters, totals,
ordering and pagination in SQL. Selected-party batch enrichment is bounded by
the requested IDs and uses the caller's connection. Missing/disabled sources
contribute no owned-table SQL; Ledger keeps the saved parties and amounts,
using its existing missing-name behavior. Names do not grant access or change
entity identity.

### Contact destinations

`contact.link-candidates` batches additional links for the offered contact IDs.
Providers owns its provider/contact join, URLs, labels and priority. The host
keeps worker links first, preserves the existing link-array order, and chooses
the main destination without knowing optional entity kinds. Contributions may
not return another contact's links or override the worker's priority.

This supplies navigation, not authorization: the destination retains its own
access checks. Disabled or missing components add no links or owned-table
queries, and saved associations are untouched.

### Component-owned record grants

`worker.view-grant`, `worker.list-grant` and `contact.view-grant` extend authority only after the
retained host checks at their original boundaries. An earlier grant must be
preserved; a missing contribution adds no authority. Contact refusal does not
veto an independent employer association.

`ledger.ea.entity-access` handles otherwise unsupported party types, separately
for view/edit. It must preserve exact persisted aliases and delegate using the
same named party ID. Unknown types remain denied; Ledger's staff and
worker/employer checks stay in the host.

Provider Login owns the provider-user contributions. Providers remains its
explicit prerequisite, and both flags gate these integrations. Requirements
metadata travels with the grants for the server's policy-administration view.
Shared authentication, account matching and cached-grant invalidation remain
host-owned. This extraction preserves legacy membership lookups rather than
using an ownership move to broaden account authority.
