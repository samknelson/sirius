# Postal address identity and import transitions

**Audience:** contact/import developers and authorized import operators.
**Update when:** address identity, line normalization, primary selection or
import-owned reconciliation changes. Maintained compatibility contract.

`street` remains line 1. `street2` is nullable; whitespace-only values become
null at storage. Line 2 participates in immutable address identity. No migration
rewrites historical combined street text; changing a line requires create-or-match,
not an immutable-field update.

S1 worker/employer loaders compare source lines separately. Their logic-version
transition makes pre-change fingerprints re-enter reconciliation once. Previously
flattened import-owned addresses stop matching: logged storage deactivates only
that import's old address and creates/matches the structured one. Other sources
are not deactivated, and identical subsequent input must not repeat the transition.
Existing primary-address protections and normal feed priority remain in force.

BTU, HTA and GBHET entry paths also use separate lines and create-or-match.
They retain previous addresses; this is not a bulk historical cleanup.
Carrier formats reuse their existing address slots rather than gaining fields.

The [historical verification](../../audits/postal-address/postal-address-lines-verification.md)
retains missing authoritative carrier-fixture findings and the limits of in-memory
replay, mocked browser checks and lack of production replay/live transmission.
