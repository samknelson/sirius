# Trust Provider Login

This removable component owns its existing login switch, permission declarations
and component-gated provider account-management policy. Shared sign-in, provider
contacts and shared ledger policies remain in core. The management policy is
registered through component startup; disabled or absent authority refuses
management requests.

Remove this directory while stopped, then discover, rebuild and restart.
Removal does not delete accounts, relationships, role grants or saved switches.
No schema change is required.
