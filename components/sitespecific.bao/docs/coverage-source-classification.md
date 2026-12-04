# Coverage source classification

While enabled, BAO contributes the exact employer Sirius IDs `COBRA` and
`13226164` to the shared `coverage.source-classification` alter hook.
Employer names and database UUIDs do not establish this classification.

The shared span derivation and membership EDI verification queries consume the
same criteria. BAO does not register a separate classifier or make EDI depend
on BAO. Disabling or removing BAO removes this contribution.

Existing denormalized spans are not automatically rewritten by a provider
change. Rebuild worker-benefit-coverage-spans through the existing denorm
controls before producing new EDI from retained data after such a change.
