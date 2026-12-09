-- Withheld-amounts triage: S2 PostgreSQL target, NOT S1 MariaDB.
-- Run the WHOLE file on one authorized connection. SELECTs only, READ ONLY.
-- Requires PostgreSQL 16+ for pg_input_is_valid (prior target inventory: 17.12).
-- No names, raw JSON, worker IDs, individual worker amounts, or writes.
-- This inventories current staging, which may differ from the supplied run.
-- Shape flags do not reproduce the loader's money parser or consumption rules.

BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';

SELECT current_database() AS database_name,
       current_setting('server_version_num') AS postgres_version,
       current_setting('transaction_read_only') AS transaction_read_only,
       to_regclass('s1_staging.records') AS staged_records,
       to_regclass('public.sitespecific_bao_withholding_allocations') AS allocations;

SELECT id, started_at, finished_at,
       report->>'loader' AS loader,
       report->'summary' AS summary,
       report->'rejectGate' AS reject_gate,
       report->'detail' AS detail
FROM s1_staging.runs
WHERE report->>'loader' = 's1-withholding-allocations'
ORDER BY id DESC
LIMIT 1;

WITH parents AS (
  SELECT nid, fields->'field_sirius_json' AS field_json
  FROM s1_staging.records
  WHERE bundle = 'sirius_log'
    AND jsonb_path_exists(fields, '$.field_sirius_category.** ? (@ == "smf:ehrs")')
    AND (position('allocate' IN (fields->'field_sirius_json')::text) > 0
      OR nid IN (
        SELECT (data->'s1'->>'parentNid')::bigint
        FROM sitespecific_bao_withholding_allocations
        WHERE data->'s1'->>'parentNid' ~ '^[0-9]+$'
      ))
), first_value AS (
  SELECT nid,
    CASE WHEN jsonb_typeof(field_json) = 'array' THEN field_json->0
         ELSE field_json END AS first_json
  FROM parents
), scalar_value AS (
  SELECT nid,
    CASE WHEN jsonb_typeof(first_json) = 'object' AND first_json ? 'value'
         THEN first_json->'value' ELSE first_json END AS raw
  FROM first_value
), parsed AS (
  SELECT nid,
    CASE WHEN jsonb_typeof(raw) = 'string'
         THEN NOT pg_input_is_valid(raw #>> '{}', 'jsonb')
         ELSE false END AS source_json_invalid,
    CASE WHEN jsonb_typeof(raw) = 'string'
         THEN CASE WHEN pg_input_is_valid(raw #>> '{}', 'jsonb')
                   THEN (raw #>> '{}')::jsonb ELSE NULL END
         ELSE raw END AS body
  FROM scalar_value
), allocation AS (
  SELECT nid, source_json_invalid, body->'allocate' AS a
  FROM parsed
), inventory AS (
  SELECT p.nid AS parent_nid, p.source_json_invalid,
         jsonb_typeof(p.a) AS allocation_type,
         jsonb_typeof(p.a->'total') AS total_type,
         p.a->>'total' AS total_text,
         jsonb_typeof(p.a->'workers') AS worker_map_type,
         w.worker_entries, w.worker_value_types,
         w.negative_worker_values, w.null_or_blank_worker_values,
         t.existing_rows, t.consumed_rows
  FROM allocation p
  CROSS JOIN LATERAL (
    SELECT count(*) AS worker_entries,
           string_agg(DISTINCT jsonb_typeof(e.value), ',' ORDER BY jsonb_typeof(e.value))
             AS worker_value_types,
           count(*) FILTER (WHERE btrim(e.value #>> '{}') ~ '^-')
             AS negative_worker_values,
           count(*) FILTER (WHERE e.value = 'null'::jsonb
             OR btrim(e.value #>> '{}') = '') AS null_or_blank_worker_values
    FROM jsonb_each(
      CASE WHEN jsonb_typeof(p.a->'workers') = 'object'
           THEN p.a->'workers' ELSE '{}'::jsonb END
    ) e
  ) w
  CROSS JOIN LATERAL (
    SELECT count(*) AS existing_rows,
           count(*) FILTER (WHERE consumed_by_payment_id IS NOT NULL) AS consumed_rows
    FROM sitespecific_bao_withholding_allocations t
    WHERE t.data->'s1'->>'parentNid' = p.nid::text
  ) t
)
SELECT parent_nid, source_json_invalid, allocation_type, total_type,
       CASE WHEN total_text IS NULL OR total_text = '' THEN 'missing_or_empty'
            WHEN btrim(total_text) ~ '^-' THEN 'negative_sign'
            WHEN btrim(replace(replace(total_text, '$', ''), ',', ''))
                 ~ '^0+([.]0+)?$' THEN 'zero'
            ELSE 'nonzero_or_needs_parser_review' END AS total_shape,
       worker_map_type, worker_entries, worker_value_types,
       negative_worker_values, null_or_blank_worker_values,
       existing_rows, consumed_rows
FROM inventory
-- Omit ordinary zero/missing totals. Keep malformed JSON and nonzero/odd totals.
WHERE source_json_invalid
   OR (total_text IS NOT NULL AND total_text <> ''
       AND btrim(replace(replace(total_text, '$', ''), ',', ''))
           !~ '^0+([.]0+)?$')
ORDER BY parent_nid;

ROLLBACK;
