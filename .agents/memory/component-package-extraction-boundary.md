---
name: Removable package safety boundaries
description: Optional source removal must preserve retained auth and identity safety; migration-data correction stays separate.
---

Treat an absent component directory as distinct from a disabled component. Retained authentication selections must not become permission to use a weaker authentication method. T631 synchronization must refuse as a whole without the installed, enabled identity authority; it must not guess worker identity or perform only the non-identity writes.

**Why:** The owner requires removable source builds against databases that still contain previous component tables and settings, without changing intended authentication or worker identity reconciliation. Refusing is safer than silently changing either authority.

**How to apply:** Preserve stable component IDs, independent switches and historical migration identities while changing directory layout. Component-owned behavior belongs behind generic host contracts, not disguised host literals. Freeman migration-artifact data correction remains separate from extraction; source removal is never authorization to delete retained data.

Preserve historical migrations' execution/discovery status as well as their
scope and version. Do not activate an undiscovered old migration just to
satisfy an ownership audit.

**Why:** A retained migration snapshot can contain corrective writes; adding
it to discovery during extraction would newly mutate saved business data.

**How to apply:** Keep conditional historical SQL explicit with its owner and
document why it is not a live prerequisite. Audit exceptions must identify
the exact migration and table, never hide active imports or queries.

Narrowly typed UI/form participation and component-owned options declarations
belong on existing contribution and options systems, not parallel frameworks.
Disabled or absent UI must preserve saved extension settings.

**Why:** The user wants to understand and approve real invocation seams,
while retaining existing saves, permissions and stored component data.

**How to apply:** Keep extensions scoped to their host operation. Do not use
UI/data preparation callbacks to grant access, replace shared authorization,
or clear settings merely because the owning component cannot render.

Browser contribution declarations must not eagerly import layouts that read
the navigation built from those same contributions. Defer those views until
the contributed route actually renders.

**Why:** This is a real initialization cycle: the navigation collection is
consumed before it exists, even when the production build and typecheck pass.

**How to apply:** Keep declaration modules light and lazy-load route/layout
implementations; verify a real browser entry point after changing discovery.

Host projections over browser contributions must also wait until lookup time
when the host is reachable through those contributions' import graph.

**Why:** Lazy route implementations do not break every initialization cycle.
An eager navigation projection can read the generated contribution list before
it has initialized; types, builds and complete server startup all still pass.

**How to apply:** Keep contribution declarations lightweight, defer circular
host projections, and exercise a real browser entry before claiming removal or
restoration works.

Exporting a self-registering policy in a generated shared barrel does not
initialize it. Its owner must import it from a live startup path.

**Why:** The modular evaluator reads a runtime registry, not component policy
descriptions; an unimported implementation refuses even authorized users.

**How to apply:** Test registration through component startup and evaluate
both an authorized and unauthorized request, without importing the policy
directly in the test.

T631 arrival remains a schedule-entry integration, not generic authentication.
Do not substitute identifiers or invent credential providers merely to avoid
an actual dependency.

**Why:** The approved extraction scope preserves shared authentication and
forbids new credential-provider frameworks. Extraction must not silently change
the destination's authority.

**How to apply:** Treat alternative arrival destinations or credentials as a
separate product decision, not an extraction workaround.

Relocated tools must resolve executable children from their module location
without changing caller-relative input/output semantics.

**Why:** Invoking a tool by its full path does not change its working directory.
A shell used to configure a cloud schedule also does not set the container's
working directory.

**How to apply:** Verify entrypoint resolution from both supported directories.
Generated container commands must explicitly establish their documented working
directory rather than assume it was inherited from the configuration shell.

Migration-only write operations belong with the temporary migration rather
than remaining in an entity owner's permanent API for hypothetical future
reuse. The owner explicitly allows harmless, read-only lookups to remain:
exclusive migration usage alone does not justify moving them.

**Why:** The owner intends to delete temporary migration components entirely,
including infrastructure elsewhere that exists solely to serve them.

**How to apply:** Check actual production callers, local aliases, internal
delegation and test-only references before deciding ownership. Keep genuinely
shared operations with their entity. Flag embedded cross-cutting mechanisms for
an architecture discussion rather than presenting them as simple method moves.
Put migration-only unlogged direct database writes in the existing S1 migration
oneoff plugin, not a new storage facade or registry.

Formerly core-owned tables need retained ownership evidence even when the
first upgrade omits their new optional owner.

**Why:** Such a database may never have written either optional ownership or
component schema state. Source removal can otherwise make retained business
tables look like unknown core drift.

**How to apply:** Keep exact historical ownership as data, not executable
feature imports or guessed prefixes. Verify a retained upgrade without prior
ownership/state, and consider partial old ownership when a component already
owned only some of its tables. Do not reset saved switches or create missing
tables merely to recognize retained ones.

Feature-owned ambient flags and helpers should move with their owner while
continuing to use the original shared request context.

**Why:** Replacing the shared context with a separate async-local instance can
change scope propagation around actors, nested work and deferred events.

**How to apply:** Augment the host's context interface from the owner and move
its scoped helpers there. Preserve the existing async-local store and call
boundaries; do not leave mandatory forwarding helpers in core.

When transferring authorization into producer metadata, compose common identity
refusals with each producer's additional checks; an object spread alone is not
a composition mechanism.

**Why:** A producer-specific identity callback displaced the common saved-scope
validator during extraction. Both checks were required, even for administrators.
The existing authorization contracts caught the regression before delivery.

**How to apply:** Check for later method overrides, not just colon-style property
assignments. Exercise mismatched saved identity through read, upload and submit
paths for each producer and actor, not only the default producer.

Source-removal verification needs a real startup in addition to typechecking.

**Why:** TypeScript accepted a missing side-effect-only shared import; full server
startup exposed the stale host dependency.

**How to apply:** Search retained host side-effect imports as well as named/type
imports. Transfer declaration initialization to the discovered owner and reach
full readiness; do not restore a mandatory core forwarding file.

Finish the ownership inventory before expensive removal/build permutations.
Import audits alone cannot find optional algorithms inside generic controllers.

**Why:** Stored wizard/kind/table IDs use different naming forms from component
IDs. Installed builds can pass while private save rules, progress projections
or bulk operations still execute in a retained host.

**How to apply:** Search dotted, hyphenated and underscored identities, not only
imports and directory names. Classify every remaining executable branch,
operator entry and guidance path; delegate domain behavior through existing
adapter/lifecycle contracts. Reuse passing checks until their measured inputs change.

Optional directory presentation must remain opt-in when a host table is also
used by restricted record pickers.

**Why:** A directory-only extension can otherwise add staff-only requests and
columns to a self-service picker even though the enclosing picker keeps its
original authorization.

**How to apply:** Keep the host's state above optional presentation providers,
use existing discovered browser wrappers, and require a component-neutral
directory opt-in. Presentation-only changes must not reset controlled inputs or
selection; actual population changes must still invalidate the selection.

Keep optional read evidence separate from workflows that require its producer.
Declare a workflow's actual prerequisite on its plugin and validate the
consumer's requested storage operation before calling it.

**Why:** Maintained coverage and eligibility infrastructure remain meaningful
without Elections, while enrollment must refuse to run without the election
writer. Making the entire consumer depend on that writer would invent a
dependency and prevent otherwise valid source removal.

**How to apply:** Use a minimal consumer-owned evidence contract and the existing
optional-storage bridge. Check source/enablement and preserve the real method
receiver; unavailable evidence adds no authority and never fabricates a record.

Preserve fail-closed guards for historical restriction fields after removing
their owner, and keep opaque stored extensions out of a host's query interpreter.

**Why:** Preserving unknown JSON is necessary for source removal, but blindly
forwarding it into a richer query language can activate filters that its own
surface never offered. Dropping an unavailable restriction can widen a report.

**How to apply:** Retain a documented vocabulary-only availability guard, including
the distinction between a selected restriction and an inactive draft. Build query
inputs from explicit host fields plus enabled, validated contributions.

Declare retained-host hooks through retained startup, not incidental imports
from optional consumers.

**Why:** An installed consumer can hide a host declaration that otherwise loads
only during lazy route registration, after alter registration has closed.
Typechecks and successful bundles do not detect that cold-start failure.

**How to apply:** Check the native production import graph with the owner absent;
load the host's declaration before closure and prove full startup and routes
before repeating the expensive verification matrix.
