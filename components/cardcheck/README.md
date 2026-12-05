# Card Check

This directory owns the discovered `cardcheck` component: definitions, cards,
signing/revocation orchestration, schema, storage, policies, notifications,
tokens, UI, built-in guidance and Card Check import tools. Removing it does not
remove generic worker, membership-history, file or electronic-signature support.
Public routes and persisted component/plugin/event/configuration IDs are stable.

## Participation

- Directory additions require the host's `directoryExtensions` opt-in. They use
  existing worker-query hooks, lazy browser slots and contributed table sections.
  Restricted pickers must not acquire staff-only authorization/dues requests.
- Saved member-status restrictions are retained. The host refuses such a
  restriction when the owner is unavailable instead of returning more workers.
- BTU integration plugins require both owners. Organizing and the invalid-card
  report remain BTU-owned, read-only consumers with local dual gates.
- Benefits and Elections retain their own feature ownership. They consume
  validated optional-storage contracts, not imports of this owner's schema or
  implementations. An unavailable configured Benefits requirement fails closed.
- Historical core migration versions 3, 1116 and 1130 retain their original
  execution scope. The exact retained-table map stays in core for upgrades whose
  first optional-component discovery happens after this source has been omitted.

## Verification and handoff

See [the extraction record](../../docs/architecture/cardcheck-extraction.md) for
the bounded proof matrix, measured results, remaining consumer references and
handoff to Contract Management. No live vendor calls are part of verification.
