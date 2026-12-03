---
name: Drift gate index predicate cast matching
description: Index expressions and partial-index predicates must mirror PostgreSQL's reflected casts and quoting to pass the drift gate.
---

The startup schema drift gate reflects index predicates and compares them, but
`normalizeIndexExpr` (in `server/services/component-schema-push.ts`, also used by
`server/services/schema-drift-check.ts`) only lowercases, strips
schema/table qualification, strips balanced outer parens, and collapses
whitespace. It does **NOT** strip `::text` (or other) casts.

**Consequence:** Postgres reflects a partial-index predicate on a `varchar`/`text`
column compared to a literal as `(col)::text = 'val'::text`. If you declare the
Drizzle index `.where(sql\`${table.col} = 'val'\`)`, the gate's "expected" stays
`col = 'val'` and "found" is `(col)::text = 'val'::text` → drift, boot refused.

**How to apply:** Write the schema predicate to match Postgres's reflected,
normalized form exactly — for a varchar/text equality use
`.where(sql\`(${table.col})::text = 'val'::text\`)`. Boolean predicates
(`is_active = true`) need no cast and match as-is. The migration SQL can stay
natural (`WHERE col = 'val'`); only the Drizzle schema declaration must mirror
the casted form. Verify by booting — the gate error prints expected vs found.

**Why:** This bit the cron-singleton partial unique index
(`plugin_configs_singleton_cron_uniq` on `(plugin_kind, plugin_id) WHERE
plugin_kind = 'cron'`); first boot failed with
`expected plugin_kind = 'cron', found (plugin_kind)::text = 'cron'::text`.

The same rule applies to **expression-index keys**, not just WHERE clauses.
Postgres reflects string literals inside functions with their inferred casts
(for example, the empty string in `nullif(btrim(email), ''::text)`). Declare
those casts in the schema expression as well.

**Why:** Semantically identical expression keys can still block startup because
the drift comparison is textual; testing the migration alone does not test
schema-declaration parity.

**How to apply:** After adding an expression index, verify a real startup
against the reflected database, not just that its SQL enforces uniqueness.
**Expression indexes too:** A GIN index on `jsonb_col -> 'key'` is reflected
as `jsonb_col -> 'key'::text`. Declare that cast explicitly in the schema's
SQL expression, or startup refuses to boot even after migration succeeds.
Declaring `jsonb_path_ops` inside the Drizzle SQL expression also fails:
the checker treats the operator class as part of the expected column text,
but the reflected column expression omits it. Use the default GIN operator
class when exact drift-gate matching matters; verify at boot, not only by
inspecting `pg_get_indexdef`.

**Reserved-word identifier quoting (same root cause):** `normalizeIndexExpr`
also does NOT strip double quotes around an *individual* identifier (it only
strips quotes on table-qualified `"tbl"."col"` and a wholly-quoted expression).
A column whose name is a reserved word (e.g. `primary`) is reflected by Postgres
with the identifier quoted in the predicate. Declaring the Drizzle predicate as
`.where(sql\`${table.primary} = true\`)` renders the column *unquoted*
(`primary = true`) → drift: `expected primary = true, found "primary" = true`.
Fix: write the identifier quoted literally — `.where(sql\`"primary" = true\`)` —
so expected and reflected both normalize to `"primary" = true`. (Bit the
`grievance_workers_one_primary_per_grievance` partial unique index.)
