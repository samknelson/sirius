-- S2 PostgreSQL 16+, NOT S1 MariaDB. Run the WHOLE file on one connection.
-- Read-only evidence, not migration policy. No names or per-worker amounts.
-- Query 1 classifies bad keys and measures aggregate rounding effects.
-- Query 2 compares payment vectors; it does NOT apply the S1 merge resolver.
-- The supplied wet run reported workersMerged=0. If that changes, or mapping
-- warnings appear, these comparisons are advisory and must not drive writes.
-- No rounding, key exclusion, payment assignment, or reject allowance is made.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '60s';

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
  SELECT nid, CASE WHEN jsonb_typeof(first_value) = 'object' AND first_value ? 'value'
                   THEN first_value->'value' ELSE first_value END AS raw
  FROM source
), parsed AS (
  SELECT nid,
    CASE WHEN jsonb_typeof(raw) = 'string'
         THEN CASE WHEN pg_input_is_valid(raw #>> '{}', 'jsonb')
                   THEN (raw #>> '{}')::jsonb END
         ELSE raw END AS body
  FROM scalar_value
), parents AS (
  SELECT nid, body->'allocate' AS a,
    CASE WHEN pg_input_is_valid(body->'allocate'->>'total', 'numeric')
         THEN (body->'allocate'->>'total')::numeric END AS header
  FROM parsed
), entries AS (
  SELECT p.nid, p.header, e.key,
    btrim(replace(replace(e.value #>> '{}', '$', ''), ',', '')) AS cleaned
  FROM parents p
  CROSS JOIN LATERAL jsonb_each(
    CASE WHEN jsonb_typeof(p.a->'workers') = 'object'
         THEN p.a->'workers' ELSE '{}'::jsonb END
  ) e
  WHERE p.header > 0
    AND NOT EXISTS (SELECT 1 FROM sitespecific_bao_withholding_allocations t
                    WHERE t.data->'s1'->>'parentNid' = p.nid::text)
), numbers AS (
  SELECT *,
    CASE WHEN pg_input_is_valid(key, 'numeric') THEN key::numeric END AS k,
    CASE WHEN cleaned ~ '^-?[0-9]+([.][0-9]+)?$'
               AND pg_input_is_valid(cleaned, 'numeric')
         THEN cleaned::numeric END AS amount
  FROM entries
), classified AS (
  SELECT *,
    CASE WHEN key = '' THEN 'empty_key'
         WHEN btrim(key) = '' THEN 'whitespace_key'
         WHEN key IN ('null','undefined','NaN','Infinity','-Infinity','total')
           THEN 'literal_' || key
         WHEN k IS NULL THEN 'other_nonnumeric_key'
         WHEN k = 0 THEN 'zero_key'
         WHEN k < 0 THEN 'negative_key'
         WHEN k > 9007199254740991 OR k = 'NaN'::numeric THEN 'unsafe_key'
         WHEN trunc(k) <> k THEN 'fractional_key'
         ELSE NULL END AS key_problem
  FROM numbers
), key_buckets AS (
  SELECT nid, key_problem, count(*) AS entries
  FROM classified WHERE key_problem IS NOT NULL GROUP BY nid, key_problem
), key_reports AS (
  SELECT nid, jsonb_agg(jsonb_build_object('kind',key_problem,'entries',entries)
                       ORDER BY key_problem) AS key_issues
  FROM key_buckets GROUP BY nid
)
SELECT c.nid AS parent_nid,
       COALESCE(k.key_issues, '[]'::jsonb) AS key_issues,
       count(*) FILTER (WHERE c.amount IS NULL) AS nonnumeric_amounts,
       count(*) FILTER (WHERE c.amount * 100 <> trunc(c.amount * 100)) AS subcent_entries,
       count(*) FILTER (WHERE abs(c.amount * 100 - trunc(c.amount * 100)) = 0.5)
         AS half_cent_entries,
       -- Totals include ALL numeric entries, including invalid-key entries.
       -- They describe a hypothetical rounding outcome, not an approved rule.
       sum(c.amount) AS source_worker_total,
       sum(round(c.amount, 2)) AS individually_rounded_worker_total,
       (sum(round(c.amount, 2)) - sum(c.amount)) * 100 AS rounding_delta_cents,
       max(c.header) AS source_header_total,
       (sum(c.amount) - max(c.header)) * 100 AS raw_worker_minus_header_cents,
       (sum(round(c.amount, 2)) - round(max(c.header), 2)) * 100
         AS rounded_worker_minus_rounded_header_cents,
       sum(c.amount) FILTER (WHERE c.key_problem IS NOT NULL) AS invalid_key_total
FROM classified c
LEFT JOIN key_reports k ON k.nid = c.nid
GROUP BY c.nid, k.key_issues
HAVING count(*) FILTER (WHERE c.key_problem IS NOT NULL
                        OR c.amount * 100 <> trunc(c.amount * 100)
                        OR c.amount IS NULL) > 0
ORDER BY c.nid;

-- Payment evidence for all parseable parents is required: one exact payment
-- may be claimed by several months, including already-imported months.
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
  SELECT nid, CASE WHEN jsonb_typeof(first_value) = 'object' AND first_value ? 'value'
                   THEN first_value->'value' ELSE first_value END AS raw
  FROM source
), parsed AS (
  SELECT nid, CASE WHEN jsonb_typeof(raw) = 'string'
    THEN CASE WHEN pg_input_is_valid(raw #>> '{}', 'jsonb')
              THEN (raw #>> '{}')::jsonb END ELSE raw END AS body
  FROM scalar_value
), parents AS (
  SELECT nid, body->'allocate' AS a,
    CASE WHEN pg_input_is_valid(body->'allocate'->>'total', 'numeric')
         THEN (body->'allocate'->>'total')::numeric END AS header
  FROM parsed
), entries AS (
  SELECT p.nid, p.header, e.key, jsonb_typeof(e.value) AS value_type,
    btrim(replace(replace(e.value #>> '{}', '$', ''), ',', '')) AS cleaned
  FROM parents p
  CROSS JOIN LATERAL jsonb_each(
    CASE WHEN jsonb_typeof(p.a->'workers') = 'object'
         THEN p.a->'workers' ELSE '{}'::jsonb END
  ) e WHERE p.header > 0
), numbers AS (
  SELECT *,
    CASE WHEN pg_input_is_valid(key, 'numeric') THEN key::numeric END AS k,
    CASE WHEN cleaned ~ '^-?[0-9]+([.][0-9]+)?$'
               AND pg_input_is_valid(cleaned, 'numeric')
         THEN cleaned::numeric END AS amount
  FROM entries
), parseable AS (
  SELECT nid, max(header) AS header, sum(amount) AS worker_total
  FROM numbers GROUP BY nid
  HAVING bool_and(k BETWEEN 1 AND 9007199254740991 AND trunc(k) = k
    AND value_type = 'string' AND amount >= 0
    AND amount * 100 = trunc(amount * 100) AND amount * 100 <= 9007199254740991)
    AND count(*) FILTER (WHERE k IS NULL OR amount IS NULL) = 0
), mapped_entries AS (
  SELECT n.nid, n.amount, w.id AS worker_id
  FROM numbers n JOIN parseable p ON p.nid = n.nid
  LEFT JOIN s1_staging.id_map m
    ON m.entity = 'worker' AND NOT m.stub AND m.s1_id =
      CASE WHEN n.k BETWEEN 1 AND 9007199254740991 AND trunc(n.k) = n.k
           THEN n.k::bigint END
  LEFT JOIN workers w ON w.id = m.s2_id
  WHERE n.amount > 0
), desired_workers AS (
  SELECT nid, worker_id, sum(amount) * 100 AS cents
  FROM mapped_entries GROUP BY nid, worker_id
), desired AS (
  SELECT p.nid, round(p.header, 2) * 100 AS header_cents, p.worker_total * 100 AS total_cents,
    COALESCE(jsonb_object_agg(d.worker_id, d.cents)
      FILTER (WHERE d.worker_id IS NOT NULL), '{}'::jsonb) AS vector,
    count(*) FILTER (WHERE d.nid IS NOT NULL AND d.worker_id IS NULL) AS unmapped_groups
  FROM parseable p LEFT JOIN desired_workers d ON d.nid = p.nid
  GROUP BY p.nid, p.header, p.worker_total
), wizard_matches AS (
  SELECT d.nid, w.id AS wizard_id, wm.employer_id, wm.year, wm.month,
         count(*) OVER (PARTITION BY d.nid) AS wizard_count
  FROM desired d JOIN wizards w ON w.data->'s1Import'->>'parentNid' = d.nid::text
    AND w.type = 'bao_monthly_hours'
    AND w.data->'s1Import'->>'kind' = 's1-employer-upload'
    AND w.data->'s1Import'->>'sourceType' = 'sirius_smf_feed_ehrs'
  JOIN s1_staging.id_map im ON im.s2_id = w.id
    AND im.entity = 's1_employer_wizard' AND im.loader = 's1-employer-wizards'
    AND NOT im.stub AND im.s1_id::text = w.data->'s1Import'->>'feedNid'
  JOIN wizard_employer_monthly wm ON wm.wizard_id = w.id
), months AS (
  SELECT d.*, w.wizard_id, w.employer_id, w.year, w.month
  FROM desired d JOIN wizard_matches w ON w.nid = d.nid
  WHERE w.wizard_count = 1
), payments AS MATERIALIZED (
  SELECT p.id, p.amount * 100 AS amount_cents, ea.entity_id AS employer_id
  FROM ledger_payments p JOIN ledger_ea ea ON ea.id = p.ledger_ea_id
  WHERE p.details->>'source' = 's1-migration'
    AND p.details->>'s1LedgerAllocated' = 'Yes'
    AND ea.entity_type = 'employer'
    AND ea.entity_id IN (SELECT employer_id FROM months)
), credits AS (
  SELECT p.id AS payment_id, -l.amount * 100 AS cents,
    CASE WHEN ea.entity_type = 'worker' THEN ARRAY[ea.entity_id::text]
         ELSE (SELECT array_agg(w.id::text) FROM workers w WHERE w.contact_id = ea.entity_id)
    END AS worker_ids
  FROM payments p JOIN ledger l ON l.reference_id = p.id
    AND l.reference_type = 'payment' AND l.charge_plugin = 's1-import'
  JOIN ledger_ea ea ON ea.id = l.ea_id AND ea.entity_type IN ('worker','contact')
), credit_workers AS (
  SELECT payment_id, worker_ids[1] AS worker_id, sum(cents) AS cents
  FROM credits WHERE cardinality(worker_ids) = 1
  GROUP BY payment_id, worker_ids[1]
), vectors AS (
  SELECT payment_id, jsonb_object_agg(worker_id, cents) AS vector, sum(cents) AS credited_cents
  FROM credit_workers GROUP BY payment_id
), unresolved AS (
  SELECT payment_id, count(*) AS entries
  FROM credits WHERE COALESCE(cardinality(worker_ids), 0) <> 1 GROUP BY payment_id
), evidence AS (
  SELECT p.*, COALESCE(v.vector, '{}'::jsonb) AS vector,
    COALESCE(v.credited_cents, 0) AS credited_cents,
    COALESCE(u.entries, 0) AS unresolved_entries
  FROM payments p LEFT JOIN vectors v ON v.payment_id = p.id
  LEFT JOIN unresolved u ON u.payment_id = p.id
), comparisons AS (
  SELECT m.nid, m.wizard_id, e.id AS payment_id, e.unresolved_entries,
    e.unresolved_entries = 0 AND e.vector = m.vector AS exact_match,
    e.amount_cents IN (m.header_cents, m.total_cents) AS payment_amount_matches,
    e.credited_cents IN (m.header_cents, m.total_cents) AS credit_total_matches
  FROM months m JOIN evidence e ON e.employer_id = m.employer_id
  WHERE e.vector <> '{}'::jsonb OR e.unresolved_entries > 0
), relevant AS (
  SELECT * FROM comparisons
  WHERE exact_match OR payment_amount_matches OR credit_total_matches
), single_exact_months AS (
  SELECT nid FROM relevant GROUP BY nid
  HAVING count(*) FILTER (WHERE exact_match) = 1
     AND count(*) FILTER (WHERE NOT exact_match) = 0
), claims AS (
  SELECT payment_id, count(*) AS exact_parent_claims
  FROM relevant r JOIN single_exact_months s ON s.nid = r.nid
  WHERE r.exact_match GROUP BY payment_id
), held AS (
  SELECT DISTINCT consumed_by_payment_id AS payment_id, wizard_id
  FROM sitespecific_bao_withholding_allocations WHERE consumed_by_payment_id IS NOT NULL
)
SELECT m.nid AS parent_nid, m.year, m.month, m.unmapped_groups,
       count(*) OVER () AS parents_returned,
       count(r.payment_id) FILTER (WHERE r.exact_match) AS exact_payments,
       count(r.payment_id) FILTER (WHERE NOT r.exact_match) AS partial_payments,
       COALESCE(jsonb_agg(jsonb_build_object(
         'paymentId', r.payment_id, 'exact', r.exact_match,
         'paymentAmountMatches', r.payment_amount_matches,
         'creditTotalMatches', r.credit_total_matches,
         'unresolvedCreditEntries', r.unresolved_entries,
         'exactParentClaims', COALESCE(c.exact_parent_claims, 0),
         'heldByOtherUpload', EXISTS (
           SELECT 1 FROM held h WHERE h.payment_id = r.payment_id AND h.wizard_id <> m.wizard_id
         )
       ) ORDER BY r.payment_id) FILTER (WHERE r.payment_id IS NOT NULL), '[]'::jsonb)
         AS relevant_payment_evidence
FROM months m LEFT JOIN relevant r ON r.nid = m.nid
LEFT JOIN claims c ON c.payment_id = r.payment_id
WHERE NOT EXISTS (SELECT 1 FROM sitespecific_bao_withholding_allocations t
                  WHERE t.data->'s1'->>'parentNid' = m.nid::text)
GROUP BY m.nid, m.year, m.month, m.unmapped_groups
ORDER BY m.nid;

ROLLBACK;
