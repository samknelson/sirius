-- Withheld-amounts source review — authorized S1 Drupal MariaDB 10.6.
-- SELECT-only queries. Each Q0/Q1/Q2/Q3 can run independently on a read-only account.
-- These result sets intentionally include S1 employer names/industries, worker NIDs,
-- and source amounts. Review and share only inside the authorized fund/S1 workflow.
-- No DDL, DML, temporary tables, session variables, or transaction commands.
-- No worker names, SSNs, free-text notes/memos, or credentials.
-- The two parent sets below are the exact 28 parser-reject and 27
-- consumption-ambiguous parents from the 2026-12-04 S2 production report.
-- S1 may have changed since that run; returned source values are current.

-- Q0: Employer and industry summary across all 55 rejected parents (28 invalid + 27 ambiguous).
WITH cohort AS (
  SELECT parent_nid, 'allocation_invalid' AS reject_class
  FROM JSON_TABLE(
    '[16952242,17099098,17382086,17382415,17382770,17384589,17384678,
      17553795,17554741,17554941,17659786,17660179,17831904,17832307,
      17852505,18021232,18146739,18147118,18147439,18434761,18434824,
      18435028,18642481,18643292,18647010,18879548,18879630,18879890]',
    '$[*]' COLUMNS (parent_nid BIGINT PATH '$')
  ) AS inv
  UNION ALL
  SELECT parent_nid, 'allocation_consumption_ambiguous' AS reject_class
  FROM JSON_TABLE(
    '[16500226,16636403,16772714,16779732,16945986,17253445,17539329,
      17826535,17851886,18002946,18003397,18027292,18042115,18156782,
      18158945,18159304,18170719,18199553,18419748,18438124,18522497,
      18639005,18639220,18887339,18915241,18920191,18920871]',
    '$[*]' COLUMNS (parent_nid BIGINT PATH '$')
  ) AS amb
), parent_info AS (
  SELECT t.parent_nid, t.reject_class,
         MIN(n.field_sirius_notes_value) AS period_key,
         MIN(f.field_sirius_json_value) AS payload
  FROM cohort AS t
  LEFT JOIN field_data_field_sirius_notes AS n
    ON n.entity_type = 'node' AND n.bundle = 'sirius_log'
   AND n.entity_id = t.parent_nid AND n.deleted = 0
  LEFT JOIN field_data_field_sirius_json AS f
    ON f.entity_type = 'node' AND f.bundle = 'sirius_log'
   AND f.entity_id = t.parent_nid AND f.deleted = 0
  GROUP BY t.parent_nid, t.reject_class
), parsed_parents AS (
  SELECT parent_nid, reject_class, period_key,
         CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
              THEN CAST(SUBSTRING_INDEX(period_key, '/', 1) AS UNSIGNED) END AS employer_nid,
         CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
              THEN CONCAT(
                SUBSTRING_INDEX(SUBSTRING_INDEX(period_key, '/', 2), '/', -1), '-',
                LPAD(SUBSTRING_INDEX(period_key, '/', -1), 2, '0')
              ) END AS ym,
         CASE WHEN JSON_VALID(payload)
               AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$.allocate.total')) REGEXP '^-?[0-9]+([.][0-9]+)?$'
              THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(payload, '$.allocate.total')) AS DECIMAL(30,2)) END AS header_total
  FROM parent_info
), employer_info AS (
  SELECT e.nid AS employer_nid,
         e.title AS employer_name,
         GROUP_CONCAT(DISTINCT ind.field_sirius_industry_tid ORDER BY ind.field_sirius_industry_tid SEPARATOR ',') AS employer_industry_tids,
         GROUP_CONCAT(DISTINCT td.name ORDER BY td.name SEPARATOR ', ') AS employer_industry
  FROM node AS e
  LEFT JOIN field_data_field_sirius_industry AS ind
    ON ind.entity_type = 'node' AND ind.bundle = 'grievance_shop'
   AND ind.entity_id = e.nid AND ind.deleted = 0
  LEFT JOIN taxonomy_term_data AS td
    ON td.tid = ind.field_sirius_industry_tid
  WHERE e.type = 'grievance_shop'
    AND e.nid IN (SELECT DISTINCT employer_nid FROM parsed_parents WHERE employer_nid IS NOT NULL)
  GROUP BY e.nid, e.title
)
SELECT p.reject_class, p.employer_nid, ei.employer_name,
       ei.employer_industry_tids, ei.employer_industry,
       COUNT(*) AS parent_count,
       MIN(p.ym) AS earliest_ym,
       MAX(p.ym) AS latest_ym,
       SUM(p.header_total) AS sum_header_total
FROM parsed_parents AS p
LEFT JOIN employer_info AS ei
  ON ei.employer_nid = p.employer_nid
GROUP BY p.reject_class, p.employer_nid, ei.employer_name,
         ei.employer_industry_tids, ei.employer_industry
ORDER BY p.reject_class, parent_count DESC, p.employer_nid;

-- Q1: Source values for the 28 allocation_invalid parents (with employer name & industry).
-- worker_nid is NULL for the 22 blank worker-map keys; do not infer an identity.
WITH cohort AS (
  SELECT parent_nid, 'allocation_invalid' AS reject_class
  FROM JSON_TABLE(
    '[16952242,17099098,17382086,17382415,17382770,17384589,17384678,
      17553795,17554741,17554941,17659786,17660179,17831904,17832307,
      17852505,18021232,18146739,18147118,18147439,18434761,18434824,
      18435028,18642481,18643292,18647010,18879548,18879630,18879890]',
    '$[*]' COLUMNS (parent_nid BIGINT PATH '$')
  ) AS ids
), payloads AS (
  SELECT t.parent_nid, t.reject_class, f.field_sirius_json_value AS payload,
         COUNT(f.entity_id) OVER (PARTITION BY t.parent_nid) AS json_field_rows
  FROM cohort AS t
  LEFT JOIN field_data_field_sirius_json AS f
    ON f.entity_type = 'node' AND f.bundle = 'sirius_log'
   AND f.entity_id = t.parent_nid AND f.deleted = 0
),
parent_info AS (
  SELECT p.parent_nid, p.reject_class, p.payload, p.json_field_rows,
         MIN(n.field_sirius_notes_value) AS period_key,
         COUNT(n.delta) AS period_key_rows
  FROM payloads AS p
  LEFT JOIN field_data_field_sirius_notes AS n
    ON n.entity_type = 'node' AND n.bundle = 'sirius_log'
   AND n.entity_id = p.parent_nid AND n.deleted = 0
  GROUP BY p.parent_nid, p.reject_class, p.payload, p.json_field_rows
),
parent_with_emp AS (
  SELECT p.*,
         CASE WHEN p.period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
              THEN CAST(SUBSTRING_INDEX(p.period_key, '/', 1) AS UNSIGNED) END AS employer_nid
  FROM parent_info AS p
),
employer_info AS (
  SELECT e.nid AS employer_nid,
         e.title AS employer_name,
         GROUP_CONCAT(DISTINCT ind.field_sirius_industry_tid ORDER BY ind.field_sirius_industry_tid SEPARATOR ',') AS employer_industry_tids,
         GROUP_CONCAT(DISTINCT td.name ORDER BY td.name SEPARATOR ', ') AS employer_industry
  FROM node AS e
  LEFT JOIN field_data_field_sirius_industry AS ind
    ON ind.entity_type = 'node' AND ind.bundle = 'grievance_shop'
   AND ind.entity_id = e.nid AND ind.deleted = 0
  LEFT JOIN taxonomy_term_data AS td
    ON td.tid = ind.field_sirius_industry_tid
  WHERE e.type = 'grievance_shop'
    AND e.nid IN (SELECT DISTINCT employer_nid FROM parent_with_emp WHERE employer_nid IS NOT NULL)
  GROUP BY e.nid, e.title
),
allocation_keys AS (
  SELECT p.*,
         ei.employer_name, ei.employer_industry_tids, ei.employer_industry,
         JSON_EXTRACT(p.payload, '$.allocate.total') AS header_json,
         JSON_EXTRACT(p.payload, '$.allocate.workers') AS workers_json,
         k.worker_key
  FROM parent_with_emp AS p
  LEFT JOIN employer_info AS ei
    ON ei.employer_nid = p.employer_nid
  JOIN JSON_TABLE(
    CASE WHEN JSON_TYPE(JSON_EXTRACT(p.payload, '$.allocate.workers')) = 'OBJECT'
         THEN JSON_KEYS(JSON_EXTRACT(p.payload, '$.allocate.workers'))
         ELSE JSON_ARRAY() END,
    '$[*]' COLUMNS (worker_key VARCHAR(255) PATH '$')
  ) AS k ON TRUE
)
SELECT parent_nid, reject_class, json_field_rows,
       CASE WHEN payload IS NULL THEN 'missing'
            WHEN JSON_VALID(payload) THEN 'valid'
            ELSE 'invalid' END AS source_json_status,
       period_key,
       employer_nid, employer_name, employer_industry_tids, employer_industry,
       CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
            THEN CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(period_key, '/', 2), '/', -1)
                      AS UNSIGNED) END AS year,
       CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
            THEN CAST(SUBSTRING_INDEX(period_key, '/', -1) AS UNSIGNED) END AS month,
       JSON_UNQUOTE(header_json) AS header_total,
       worker_key,
       CASE WHEN worker_key REGEXP '^[1-9][0-9]*$' AND CHAR_LENGTH(worker_key) <= 15
            THEN CAST(worker_key AS UNSIGNED) END AS worker_nid,
       JSON_UNQUOTE(JSON_EXTRACT(workers_json, CONCAT('$.', JSON_QUOTE(worker_key))))
         AS source_worker_amount,
       CASE WHEN worker_key = '' THEN 'EMPTY_KEY_NO_WORKER_NID'
            WHEN worker_key REGEXP '^[1-9][0-9]*$' AND CHAR_LENGTH(worker_key) <= 15
              THEN 'NUMERIC_KEY'
            ELSE 'NONSTANDARD_KEY_REVIEW' END AS key_shape,
       CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) REGEXP '^-?[0-9]+([.][0-9]+)?$'
            THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) AS DECIMAL(30,8)) END AS amount_as_decimal,
       CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) REGEXP '^-?[0-9]+([.][0-9]+)?$'
              AND CAST(JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) AS DECIMAL(30,8)) * 100 <>
                  ROUND(CAST(JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) AS DECIMAL(30,8)) * 100, 0)
            THEN 1 ELSE 0 END AS is_subcent
FROM allocation_keys
ORDER BY parent_nid, worker_key;

-- Q2: S1 withheld worker NIDs and amounts for the 27 payment-ambiguous parents
-- (with employer name & industry). Source allocation evidence, not a payment conclusion.
WITH cohort AS (
  SELECT parent_nid, 'allocation_consumption_ambiguous' AS reject_class
  FROM JSON_TABLE(
    '[16500226,16636403,16772714,16779732,16945986,17253445,17539329,
      17826535,17851886,18002946,18003397,18027292,18042115,18156782,
      18158945,18159304,18170719,18199553,18419748,18438124,18522497,
      18639005,18639220,18887339,18915241,18920191,18920871]',
    '$[*]' COLUMNS (parent_nid BIGINT PATH '$')
  ) AS ids
), payloads AS (
  SELECT t.parent_nid, t.reject_class, f.field_sirius_json_value AS payload,
         COUNT(f.entity_id) OVER (PARTITION BY t.parent_nid) AS json_field_rows
  FROM cohort AS t
  LEFT JOIN field_data_field_sirius_json AS f
    ON f.entity_type = 'node' AND f.bundle = 'sirius_log'
   AND f.entity_id = t.parent_nid AND f.deleted = 0
),
parent_info AS (
  SELECT p.parent_nid, p.reject_class, p.payload, p.json_field_rows,
         MIN(n.field_sirius_notes_value) AS period_key,
         COUNT(n.delta) AS period_key_rows
  FROM payloads AS p
  LEFT JOIN field_data_field_sirius_notes AS n
    ON n.entity_type = 'node' AND n.bundle = 'sirius_log'
   AND n.entity_id = p.parent_nid AND n.deleted = 0
  GROUP BY p.parent_nid, p.reject_class, p.payload, p.json_field_rows
),
parent_with_emp AS (
  SELECT p.*,
         CASE WHEN p.period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
              THEN CAST(SUBSTRING_INDEX(p.period_key, '/', 1) AS UNSIGNED) END AS employer_nid
  FROM parent_info AS p
),
employer_info AS (
  SELECT e.nid AS employer_nid,
         e.title AS employer_name,
         GROUP_CONCAT(DISTINCT ind.field_sirius_industry_tid ORDER BY ind.field_sirius_industry_tid SEPARATOR ',') AS employer_industry_tids,
         GROUP_CONCAT(DISTINCT td.name ORDER BY td.name SEPARATOR ', ') AS employer_industry
  FROM node AS e
  LEFT JOIN field_data_field_sirius_industry AS ind
    ON ind.entity_type = 'node' AND ind.bundle = 'grievance_shop'
   AND ind.entity_id = e.nid AND ind.deleted = 0
  LEFT JOIN taxonomy_term_data AS td
    ON td.tid = ind.field_sirius_industry_tid
  WHERE e.type = 'grievance_shop'
    AND e.nid IN (SELECT DISTINCT employer_nid FROM parent_with_emp WHERE employer_nid IS NOT NULL)
  GROUP BY e.nid, e.title
),
allocation_keys AS (
  SELECT p.*,
         ei.employer_name, ei.employer_industry_tids, ei.employer_industry,
         JSON_EXTRACT(p.payload, '$.allocate.total') AS header_json,
         JSON_EXTRACT(p.payload, '$.allocate.workers') AS workers_json,
         k.worker_key
  FROM parent_with_emp AS p
  LEFT JOIN employer_info AS ei
    ON ei.employer_nid = p.employer_nid
  JOIN JSON_TABLE(
    CASE WHEN JSON_TYPE(JSON_EXTRACT(p.payload, '$.allocate.workers')) = 'OBJECT'
         THEN JSON_KEYS(JSON_EXTRACT(p.payload, '$.allocate.workers'))
         ELSE JSON_ARRAY() END,
    '$[*]' COLUMNS (worker_key VARCHAR(255) PATH '$')
  ) AS k ON TRUE
)
SELECT parent_nid, reject_class, json_field_rows,
       CASE WHEN payload IS NULL THEN 'missing'
            WHEN JSON_VALID(payload) THEN 'valid'
            ELSE 'invalid' END AS source_json_status,
       period_key,
       employer_nid, employer_name, employer_industry_tids, employer_industry,
       CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
            THEN CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(period_key, '/', 2), '/', -1)
                      AS UNSIGNED) END AS year,
       CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
            THEN CAST(SUBSTRING_INDEX(period_key, '/', -1) AS UNSIGNED) END AS month,
       JSON_UNQUOTE(header_json) AS header_total,
       worker_key,
       CASE WHEN worker_key REGEXP '^[1-9][0-9]*$' AND CHAR_LENGTH(worker_key) <= 15
            THEN CAST(worker_key AS UNSIGNED) END AS worker_nid,
       JSON_UNQUOTE(JSON_EXTRACT(workers_json, CONCAT('$.', JSON_QUOTE(worker_key))))
         AS source_worker_amount,
       CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) REGEXP '^-?[0-9]+([.][0-9]+)?$'
            THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) AS DECIMAL(30,8)) END AS amount_as_decimal,
       CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) REGEXP '^-?[0-9]+([.][0-9]+)?$'
              AND CAST(JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) AS DECIMAL(30,8)) * 100 <>
                  ROUND(CAST(JSON_UNQUOTE(JSON_EXTRACT(
                    workers_json, CONCAT('$.', JSON_QUOTE(worker_key))
                 )) AS DECIMAL(30,8)) * 100, 0)
            THEN 1 ELSE 0 END AS is_subcent
FROM allocation_keys
ORDER BY parent_nid, worker_key;

-- Q3: Candidate S1 allocated-payment ledger rows for workers in the 27
-- ambiguous parents (with employer name & industry). S1 ledger amounts use
-- the ledger sign; compare as credits by negating ledger_amount.
WITH cohort AS (
  SELECT parent_nid
  FROM JSON_TABLE(
    '[16500226,16636403,16772714,16779732,16945986,17253445,17539329,
      17826535,17851886,18002946,18003397,18027292,18042115,18156782,
      18158945,18159304,18170719,18199553,18419748,18438124,18522497,
      18639005,18639220,18887339,18915241,18920191,18920871]',
    '$[*]' COLUMNS (parent_nid BIGINT PATH '$')
  ) AS ids
), payloads AS (
  SELECT t.parent_nid, f.field_sirius_json_value AS payload,
         MIN(n.field_sirius_notes_value) AS period_key
  FROM cohort AS t
  JOIN field_data_field_sirius_json AS f
    ON f.entity_type = 'node' AND f.bundle = 'sirius_log'
   AND f.entity_id = t.parent_nid AND f.deleted = 0
  LEFT JOIN field_data_field_sirius_notes AS n
    ON n.entity_type = 'node' AND n.bundle = 'sirius_log'
   AND n.entity_id = t.parent_nid AND n.deleted = 0
  GROUP BY t.parent_nid, f.field_sirius_json_value
),
parent_with_emp AS (
  SELECT p.parent_nid, p.payload,
         CASE WHEN p.period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
              THEN CAST(SUBSTRING_INDEX(p.period_key, '/', 1) AS UNSIGNED) END AS employer_nid
  FROM payloads AS p
),
employer_info AS (
  SELECT e.nid AS employer_nid,
         e.title AS employer_name,
         GROUP_CONCAT(DISTINCT ind.field_sirius_industry_tid ORDER BY ind.field_sirius_industry_tid SEPARATOR ',') AS employer_industry_tids,
         GROUP_CONCAT(DISTINCT td.name ORDER BY td.name SEPARATOR ', ') AS employer_industry
  FROM node AS e
  LEFT JOIN field_data_field_sirius_industry AS ind
    ON ind.entity_type = 'node' AND ind.bundle = 'grievance_shop'
   AND ind.entity_id = e.nid AND ind.deleted = 0
  LEFT JOIN taxonomy_term_data AS td
    ON td.tid = ind.field_sirius_industry_tid
  WHERE e.type = 'grievance_shop'
    AND e.nid IN (SELECT DISTINCT employer_nid FROM parent_with_emp WHERE employer_nid IS NOT NULL)
  GROUP BY e.nid, e.title
),
allocation_keys AS (
  SELECT p.parent_nid, p.employer_nid,
         ei.employer_name, ei.employer_industry_tids, ei.employer_industry,
         k.worker_key
  FROM parent_with_emp AS p
  LEFT JOIN employer_info AS ei
    ON ei.employer_nid = p.employer_nid
  JOIN JSON_TABLE(
    CASE WHEN JSON_TYPE(JSON_EXTRACT(p.payload, '$.allocate.workers')) = 'OBJECT'
         THEN JSON_KEYS(JSON_EXTRACT(p.payload, '$.allocate.workers'))
         ELSE JSON_ARRAY() END,
    '$[*]' COLUMNS (worker_key VARCHAR(255) PATH '$')
  ) AS k ON TRUE
),
workers AS (
  SELECT DISTINCT parent_nid, employer_nid, employer_name,
         employer_industry_tids, employer_industry,
         CAST(worker_key AS UNSIGNED) AS worker_nid
  FROM allocation_keys
  WHERE worker_key REGEXP '^[1-9][0-9]*$' AND CHAR_LENGTH(worker_key) <= 15
),
worker_contacts AS (
  SELECT w.parent_nid, w.employer_nid, w.employer_name,
         w.employer_industry_tids, w.employer_industry,
         w.worker_nid, w.worker_nid AS participant_nid
  FROM workers AS w
  UNION
  SELECT w.parent_nid, w.employer_nid, w.employer_name,
         w.employer_industry_tids, w.employer_industry,
         w.worker_nid, c.field_sirius_contact_target_id AS participant_nid
  FROM workers AS w
  JOIN field_data_field_sirius_contact AS c
    ON c.entity_type = 'node' AND c.bundle = 'sirius_worker'
   AND c.entity_id = w.worker_nid AND c.deleted = 0
),
allocated_payments AS (
  SELECT p.nid AS payment_nid,
         MIN(la.field_sirius_ledger_account_target_id) AS account_nid,
         MIN(a.field_sirius_ledger_allocated_value) AS allocated_flag,
         MIN(d.field_sirius_dollar_amt_value) AS payment_amount,
         MIN(s.field_sirius_payment_status_value) AS payment_status,
         MIN(dt.field_sirius_datetime_created_value) AS created_value
  FROM node AS p
  JOIN field_data_field_sirius_ledger_allocated AS a
    ON a.entity_type = 'node' AND a.bundle = 'sirius_payment'
   AND a.entity_id = p.nid AND a.deleted = 0
  LEFT JOIN field_data_field_sirius_ledger_account AS la
    ON la.entity_type = 'node' AND la.bundle = 'sirius_payment'
   AND la.entity_id = p.nid AND la.deleted = 0
  LEFT JOIN field_data_field_sirius_dollar_amt AS d
    ON d.entity_type = 'node' AND d.bundle = 'sirius_payment'
   AND d.entity_id = p.nid AND d.deleted = 0
  LEFT JOIN field_data_field_sirius_payment_status AS s
    ON s.entity_type = 'node' AND s.bundle = 'sirius_payment'
   AND s.entity_id = p.nid AND s.deleted = 0
  LEFT JOIN field_data_field_sirius_datetime_created AS dt
    ON dt.entity_type = 'node' AND dt.bundle = 'sirius_payment'
   AND dt.entity_id = p.nid AND dt.deleted = 0
  WHERE p.type = 'sirius_payment'
  GROUP BY p.nid
  HAVING MIN(a.field_sirius_ledger_allocated_value) = 'Yes'
)
SELECT wc.parent_nid, wc.employer_nid, wc.employer_name,
       wc.employer_industry_tids, wc.employer_industry,
       wc.worker_nid AS withholding_worker_nid,
       ap.payment_nid, ap.payment_status, ap.allocated_flag,
       ap.payment_amount, ap.account_nid, ap.created_value,
       ar.ledger_id, ar.ledger_participant AS ledger_participant_nid,
       ar.ledger_amount,
       -ar.ledger_amount AS payment_worker_credit
FROM worker_contacts AS wc
JOIN sirius_ledger_ar AS ar
  ON ar.ledger_participant = wc.participant_nid
JOIN allocated_payments AS ap
  ON ap.payment_nid = ar.ledger_reference
WHERE ar.ledger_status = 'Cleared'
ORDER BY wc.parent_nid, ap.payment_nid, wc.worker_nid, ar.ledger_id
LIMIT 20000;

-- Q4: Inspect the 29 Hospitality parents already imported in Run 1467 (filtered from
-- the 62 imported parents to industry tid 1493), including whether those employers
-- have any S1 allocated payments at all.
WITH imported_cohort AS (
  SELECT parent_nid
  FROM JSON_TABLE(
    '[14803380,16270888,16470319,16684614,16945334,17072628,17077993,
      17086578,17086840,17106738,17116092,17233439,17247027,17247107,
      17382588,17403791,17404512,17448453,17521901,17532446,17552971,
      17557459,17558060,17639053,17641075,17649556,17659851,17668869,
      17668951,17832102,17836444,17855518,17995552,18005838,18021529,
      18021682,18027544,18029695,18151802,18151890,18429262,18442294,
      18445198,18445271,18633254,18646648,18646786,18673001,18724490,
      18771383,18870042,18880395,18903236,18912356,18912365,18985321,
      19013933,19014612,19014888,19101984,19107372,19108823]',
    '$[*]' COLUMNS (parent_nid BIGINT PATH '$')
  ) AS ids
), parent_info AS (
  SELECT t.parent_nid,
         MIN(n.field_sirius_notes_value) AS period_key,
         MIN(f.field_sirius_json_value) AS payload
  FROM imported_cohort AS t
  LEFT JOIN field_data_field_sirius_notes AS n
    ON n.entity_type = 'node' AND n.bundle = 'sirius_log'
   AND n.entity_id = t.parent_nid AND n.deleted = 0
  LEFT JOIN field_data_field_sirius_json AS f
    ON f.entity_type = 'node' AND f.bundle = 'sirius_log'
   AND f.entity_id = t.parent_nid AND f.deleted = 0
  GROUP BY t.parent_nid
), parsed_parents AS (
  SELECT parent_nid, period_key, payload,
         CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
              THEN CAST(SUBSTRING_INDEX(period_key, '/', 1) AS UNSIGNED) END AS employer_nid,
         CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
              THEN CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(period_key, '/', 2), '/', -1) AS UNSIGNED) END AS year,
         CASE WHEN period_key REGEXP '^[1-9][0-9]*/[12][0-9]{3}/(0?[1-9]|1[0-2])$'
              THEN CAST(SUBSTRING_INDEX(period_key, '/', -1) AS UNSIGNED) END AS month,
         CASE WHEN JSON_VALID(payload)
               AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$.allocate.total')) REGEXP '^-?[0-9]+([.][0-9]+)?$'
              THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(payload, '$.allocate.total')) AS DECIMAL(30,2)) END AS header_total
  FROM parent_info
), hospitality_employers AS (
  SELECT e.nid AS employer_nid,
         e.title AS employer_name,
         GROUP_CONCAT(DISTINCT td.name ORDER BY td.name SEPARATOR ', ') AS employer_industry
  FROM node AS e
  JOIN field_data_field_sirius_industry AS ind
    ON ind.entity_type = 'node' AND ind.bundle = 'grievance_shop'
   AND ind.entity_id = e.nid AND ind.deleted = 0
  LEFT JOIN taxonomy_term_data AS td
    ON td.tid = ind.field_sirius_industry_tid
  WHERE e.type = 'grievance_shop'
    AND e.nid IN (SELECT DISTINCT employer_nid FROM parsed_parents WHERE employer_nid IS NOT NULL)
  GROUP BY e.nid, e.title
  HAVING SUM(CASE WHEN ind.field_sirius_industry_tid = 1493 THEN 1 ELSE 0 END) > 0
), worker_stats AS (
  SELECT p.parent_nid,
         COUNT(*) AS worker_count,
         SUM(CAST(JSON_UNQUOTE(JSON_EXTRACT(JSON_EXTRACT(p.payload, '$.allocate.workers'), CONCAT('$.', JSON_QUOTE(k.worker_key)))) AS DECIMAL(30,2))) AS sum_worker_amounts,
         MIN(CAST(JSON_UNQUOTE(JSON_EXTRACT(JSON_EXTRACT(p.payload, '$.allocate.workers'), CONCAT('$.', JSON_QUOTE(k.worker_key)))) AS DECIMAL(30,2))) AS min_worker_amt,
         MAX(CAST(JSON_UNQUOTE(JSON_EXTRACT(JSON_EXTRACT(p.payload, '$.allocate.workers'), CONCAT('$.', JSON_QUOTE(k.worker_key)))) AS DECIMAL(30,2))) AS max_worker_amt
  FROM parsed_parents AS p
  JOIN hospitality_employers AS he ON he.employer_nid = p.employer_nid
  JOIN JSON_TABLE(
    CASE WHEN JSON_TYPE(JSON_EXTRACT(p.payload, '$.allocate.workers')) = 'OBJECT'
         THEN JSON_KEYS(JSON_EXTRACT(p.payload, '$.allocate.workers'))
         ELSE JSON_ARRAY() END,
    '$[*]' COLUMNS (worker_key VARCHAR(255) PATH '$')
  ) AS k ON TRUE
  GROUP BY p.parent_nid
), employer_alloc_payments AS (
  SELECT py.field_sirius_payer_target_id AS employer_nid,
         COUNT(DISTINCT p.nid) AS allocated_payment_count,
         GROUP_CONCAT(DISTINCT la.field_sirius_ledger_account_target_id ORDER BY la.field_sirius_ledger_account_target_id SEPARATOR ',') AS allocated_payment_accounts
  FROM node AS p
  JOIN field_data_field_sirius_payer AS py
    ON py.entity_type = 'node' AND py.bundle = 'sirius_payment'
   AND py.entity_id = p.nid AND py.deleted = 0
  JOIN field_data_field_sirius_ledger_allocated AS a
    ON a.entity_type = 'node' AND a.bundle = 'sirius_payment'
   AND a.entity_id = p.nid AND a.deleted = 0
   AND a.field_sirius_ledger_allocated_value = 'Yes'
  LEFT JOIN field_data_field_sirius_ledger_account AS la
    ON la.entity_type = 'node' AND la.bundle = 'sirius_payment'
   AND la.entity_id = p.nid AND la.deleted = 0
  WHERE p.type = 'sirius_payment'
    AND py.field_sirius_payer_target_id IN (SELECT employer_nid FROM hospitality_employers)
  GROUP BY py.field_sirius_payer_target_id
)
SELECT p.parent_nid, p.employer_nid, he.employer_name, he.employer_industry,
       p.year, p.month, p.header_total,
       ws.worker_count, ws.sum_worker_amounts, ws.min_worker_amt, ws.max_worker_amt,
       COALESCE(eap.allocated_payment_count, 0) AS employer_allocated_payment_count,
       eap.allocated_payment_accounts
FROM parsed_parents AS p
JOIN hospitality_employers AS he ON he.employer_nid = p.employer_nid
LEFT JOIN worker_stats AS ws ON ws.parent_nid = p.parent_nid
LEFT JOIN employer_alloc_payments AS eap ON eap.employer_nid = p.employer_nid
ORDER BY he.employer_name, p.year, p.month;

-- Q5: Payment metadata (title, dates, check number, sirius_id, notes, JSON) for
-- the 40 relevant S1 allocated payments matching the 27 Event Center ambiguous parents.
WITH pay_cohort AS (
  SELECT payment_nid
  FROM JSON_TABLE(
    '[16293706,16507289,16683421,16829378,16961879,16962024,16962071,17036380,
      17149634,17160166,17236841,17247614,17267041,17267596,17449328,17558966,
      17707080,17866937,17866947,17952979,18036049,18063406,18161566,18166015,
      18166624,18174574,18464517,18464527,18464533,18464535,18464963,18464965,
      18562720,18726368,18867144,18867360,18867445,18867654,18867859,18948111]',
    '$[*]' COLUMNS (payment_nid BIGINT PATH '$')
  ) AS ids
), employer_info AS (
  SELECT e.nid AS employer_nid,
         e.title AS employer_name,
         GROUP_CONCAT(DISTINCT td.name ORDER BY td.name SEPARATOR ', ') AS employer_industry
  FROM node AS e
  LEFT JOIN field_data_field_sirius_industry AS ind
    ON ind.entity_type = 'node' AND ind.bundle = 'grievance_shop'
   AND ind.entity_id = e.nid AND ind.deleted = 0
  LEFT JOIN taxonomy_term_data AS td
    ON td.tid = ind.field_sirius_industry_tid
  WHERE e.type = 'grievance_shop'
  GROUP BY e.nid, e.title
)
SELECT py.field_sirius_payer_target_id AS employer_nid,
       ei.employer_name,
       ei.employer_industry,
       p.nid AS payment_nid,
       p.title AS payment_title,
       MIN(s.field_sirius_payment_status_value) AS payment_status,
       MIN(a.field_sirius_ledger_allocated_value) AS allocated_flag,
       MIN(d.field_sirius_dollar_amt_value) AS payment_amount,
       MIN(la.field_sirius_ledger_account_target_id) AS account_nid,
       MIN(dtp.field_sirius_datetime_value) AS payment_date,
       MIN(dtc.field_sirius_datetime_created_value) AS created_date,
       MIN(chk.field_sirius_check_number_value) AS check_number,
       MIN(sid.field_sirius_id_value) AS sirius_id,
       MIN(nt.field_sirius_notes_value) AS notes,
       MIN(js.field_sirius_json_value) AS payment_json
FROM pay_cohort AS c
JOIN node AS p
  ON p.nid = c.payment_nid AND p.type = 'sirius_payment'
LEFT JOIN field_data_field_sirius_payer AS py
  ON py.entity_type = 'node' AND py.bundle = 'sirius_payment'
 AND py.entity_id = p.nid AND py.deleted = 0
LEFT JOIN employer_info AS ei
  ON ei.employer_nid = py.field_sirius_payer_target_id
LEFT JOIN field_data_field_sirius_payment_status AS s
  ON s.entity_type = 'node' AND s.bundle = 'sirius_payment'
 AND s.entity_id = p.nid AND s.deleted = 0
LEFT JOIN field_data_field_sirius_ledger_allocated AS a
  ON a.entity_type = 'node' AND a.bundle = 'sirius_payment'
 AND a.entity_id = p.nid AND a.deleted = 0
LEFT JOIN field_data_field_sirius_dollar_amt AS d
  ON d.entity_type = 'node' AND d.bundle = 'sirius_payment'
 AND d.entity_id = p.nid AND d.deleted = 0
LEFT JOIN field_data_field_sirius_ledger_account AS la
  ON la.entity_type = 'node' AND la.bundle = 'sirius_payment'
 AND la.entity_id = p.nid AND la.deleted = 0
LEFT JOIN field_data_field_sirius_datetime AS dtp
  ON dtp.entity_type = 'node' AND dtp.bundle = 'sirius_payment'
 AND dtp.entity_id = p.nid AND dtp.deleted = 0
LEFT JOIN field_data_field_sirius_datetime_created AS dtc
  ON dtc.entity_type = 'node' AND dtc.bundle = 'sirius_payment'
 AND dtc.entity_id = p.nid AND dtc.deleted = 0
LEFT JOIN field_data_field_sirius_check_number AS chk
  ON chk.entity_type = 'node' AND chk.bundle = 'sirius_payment'
 AND chk.entity_id = p.nid AND chk.deleted = 0
LEFT JOIN field_data_field_sirius_id AS sid
  ON sid.entity_type = 'node' AND sid.bundle = 'sirius_payment'
 AND sid.entity_id = p.nid AND sid.deleted = 0
LEFT JOIN field_data_field_sirius_notes AS nt
  ON nt.entity_type = 'node' AND nt.bundle = 'sirius_payment'
 AND nt.entity_id = p.nid AND nt.deleted = 0
LEFT JOIN field_data_field_sirius_json AS js
  ON js.entity_type = 'node' AND js.bundle = 'sirius_payment'
 AND js.entity_id = p.nid AND js.deleted = 0
GROUP BY py.field_sirius_payer_target_id, ei.employer_name, ei.employer_industry, p.nid, p.title
ORDER BY ei.employer_name, created_date, p.nid;
