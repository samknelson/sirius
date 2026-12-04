# Legacy provenance columns

These existing columns remain component-owned exceptions until their separate
retirement work lands. Their declarations live in `developer-checks.json`, not
the core allowlist. This extraction does not add or remove these columns.

| Tables | Column | Existing retirement work |
| --- | --- | --- |
| `sitespecific_bao_cases`, `sitespecific_bao_case_documents`, `sitespecific_bao_case_comms` | `created_at` | Retire BAO Case Timestamps |
| `sitespecific_bao_dc_cases`, `sitespecific_bao_dc_case_months`, `sitespecific_bao_dc_denial_letters`, `sitespecific_bao_dc_documents`, `sitespecific_bao_dc_events` | `created_at` | Retire BAO DC Timestamps |
