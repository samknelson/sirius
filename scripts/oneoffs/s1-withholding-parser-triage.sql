-- S2 production PostgreSQL 16+, not S1 MariaDB. Run WHOLE file, one connection.
-- READ ONLY; no names, worker IDs, raw values, or individual worker amounts.
-- Investigates the 55 no-row parents from the supplied 117-parent inventory.
-- Does not reproduce consumption matching, authorize rejects, or change parsing.
-- Numeric header handling and exotic JS Number(key) syntax are not reproduced;
-- numeric worker keys are checked with PostgreSQL numeric input as an aid.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';

WITH source AS (
  SELECT nid,
    CASE WHEN jsonb_typeof(fields->'field_sirius_json') = 'array'
         THEN fields->'field_sirius_json'->0
         ELSE fields->'field_sirius_json' END AS first_value
  FROM s1_staging.records
  WHERE bundle = 'sirius_log'
    AND jsonb_path_exists(fields, '$.field_sirius_category.** ? (@ == "smf:ehrs")')
    AND position('allocate' IN (fields->'field_sirius_json')::text) > 0
), scalar_value AS (
  SELECT nid,
    CASE WHEN jsonb_typeof(first_value) = 'object' AND first_value ? 'value'
         THEN first_value->'value' ELSE first_value END AS raw
  FROM source
), parsed AS (
  SELECT nid,
    CASE WHEN jsonb_typeof(raw) = 'string'
         THEN CASE WHEN pg_input_is_valid(raw #>> '{}', 'jsonb')
                   THEN (raw #>> '{}')::jsonb ELSE NULL END
         ELSE raw END AS body
  FROM scalar_value
), parents AS (
  SELECT nid, body->'allocate' AS a
  FROM parsed
  WHERE body->'allocate'->>'total' IS NOT NULL
    AND body->'allocate'->>'total' <> ''
    AND btrim(replace(replace(body->'allocate'->>'total', '$', ''), ',', ''))
        !~ '^0+([.]0+)?$'
    AND NOT EXISTS (
      SELECT 1 FROM sitespecific_bao_withholding_allocations t
      WHERE t.data->'s1'->>'parentNid' = parsed.nid::text
    )
), entries AS (
  SELECT p.nid, e.key,
         jsonb_typeof(e.value) AS value_type,
         btrim(replace(replace(e.value #>> '{}', '$', ''), ',', '')) AS cleaned
  FROM parents p
  CROSS JOIN LATERAL jsonb_each(
    CASE WHEN jsonb_typeof(p.a->'workers') = 'object'
         THEN p.a->'workers' ELSE '{}'::jsonb END
  ) e
), numbers AS (
  SELECT *,
    CASE WHEN pg_input_is_valid(key, 'numeric') THEN key::numeric END AS key_number,
    CASE WHEN cleaned ~ '^-?[0-9]+([.][0-9]+)?$'
               AND pg_input_is_valid(cleaned, 'numeric')
         THEN cleaned::numeric END AS amount_number
  FROM entries
), reasons AS (
  SELECT nid,
    CASE
      WHEN key_number IS NULL OR key_number NOT BETWEEN 1 AND 9007199254740991
        OR trunc(key_number) <> key_number THEN 'worker_key_needs_review'
      WHEN value_type NOT IN ('string', 'number') THEN 'unsupported_amount_type'
      WHEN value_type = 'string' AND amount_number IS NULL THEN 'amount_format'
      WHEN amount_number < 0 THEN 'negative_amount'
      WHEN value_type = 'string' AND
           substring(split_part(cleaned, '.', 2) FROM 3) ~ '[1-9]'
        THEN 'nonzero_subcent_digits'
      WHEN amount_number * 100 > 9007199254740991 THEN 'unsafe_cent_integer'
      ELSE NULL
    END AS reason,
    -- Only punctuation/spacing and generic digit markers; never raw amounts.
    -- Limit display length even if a malformed field is unusually large.
    left(regexp_replace(regexp_replace(cleaned, '[0-9]', '#', 'g'),
                        '[^#.,+eE$[:space:]-]', '?', 'g'), 64) AS amount_shape
  FROM numbers
), buckets AS (
  SELECT nid, reason, count(*) AS entries,
    array_agg(DISTINCT amount_shape) FILTER (WHERE reason IS NOT NULL) AS amount_shapes
  FROM reasons
  WHERE reason IS NOT NULL
  GROUP BY nid, reason
), per_parent AS (
  SELECT p.nid AS parent_nid,
    CASE WHEN count(b.reason) = 0 THEN 'no_worker_parser_issue_detected'
         ELSE 'worker_parser_issue_detected' END AS parser_triage,
    COALESCE(jsonb_agg(jsonb_build_object(
      'reason', b.reason, 'entries', b.entries, 'amountShapes', b.amount_shapes
    ) ORDER BY b.reason) FILTER (WHERE b.reason IS NOT NULL), '[]'::jsonb) AS issues
  FROM parents p
  LEFT JOIN buckets b ON b.nid = p.nid
  GROUP BY p.nid
)
SELECT parent_nid, parser_triage, issues,
       count(*) OVER (PARTITION BY parser_triage) AS parents_in_this_group
FROM per_parent
ORDER BY parser_triage, parent_nid;

ROLLBACK;
