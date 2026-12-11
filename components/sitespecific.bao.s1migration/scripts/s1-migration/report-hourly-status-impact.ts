/**
 * Read-only decision-impact report for BAO hourly billing status settings
 * (Employer Contributions and Hospitality Workforce Partnership).
 *
 * Writes NOTHING to the database (all queries run inside a read-only
 * transaction). Outputs JSON and CSV summaries to `--out-dir` and prints a
 * concise summary to stdout. Never emits worker names or personal identifiers;
 * caps sample hours IDs at 10 per bucket.
 *
 * Usage:
 *   npx tsx scripts/s1-migration/report-hourly-status-impact.ts \
 *     [--account er|hwp|all] \
 *     [--billed ACTIVE,LOA,MILITARY,TERM,DECEASED] \
 *     [--non-billed FMLA,COBRA,DISABILITY,NOCHARGE,INITELIG,ECHP] \
 *     [--from YYYY-MM] [--to YYYY-MM] \
 *     [--preset er-configured|er-s1-policy|hwp-assumed|hwp-cobra|hwp-disability|hwp-fmla|all-presets] \
 *     [--out-dir scratch/reports/hourly-status-impact]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { db, pool } from "../../../../server/storage/db";
import { resolveEnabledHourlyConfigs, type HourlyAccountConfigInfo } from "./lib/category-accounts";
import {
  S1_EMPLOYER_CONTRIB_ACCOUNT_NID,
  S1_HWP_ACCOUNT_NID,
  S1_IMPORT_PLUGIN,
  S2_HOURLY_CHARGE_PLUGIN_ID,
} from "./lib/s1-charge-attribution";
import {
  ALL_IMPACT_PRESETS,
  HWP_INSTANCE_POLICY_CODES,
  HourlyImpactAggregator,
  buildHwpPresetPolicy,
  centsToDollars,
  classifyHourlyImpactMonth,
  formatImpactBucketsCsv,
  isStatusBilledByCandidate,
  lookupEffectiveRate,
  normalizeStatusCode,
  parseStatusCodeList,
  type CandidateStatusPolicy,
  type EffectiveRateRecord,
  type HourlyAccountKey,
  type ImpactPresetName,
} from "./lib/hourly-status-impact";
import { toCents } from "./lib/parity";
import { resolveDatabaseUrl, describeDatabaseTarget } from "../../../../shared/database-url";

const rowsOf = <T = Record<string, any>>(r: unknown): T[] => (r as { rows: T[] }).rows;

function readArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx < 0) return undefined;
  return process.argv[idx + 1];
}

function parseYearMonth(raw: string | undefined, flag: string): { year: number; month: number } | null {
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(raw.trim());
  if (!m) throw new Error(`Invalid ${flag} value "${raw}": expected YYYY-MM`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) throw new Error(`Invalid ${flag} month "${raw}"`);
  return { year, month };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function ymString(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

function ymdString(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day || 1)}`;
}

interface HoursMonthRow {
  hoursId: string;
  employerId: string;
  year: number;
  month: number;
  day: number;
  hours: number;
  statusId: string;
  statusCode: string;
  statusName: string;
  employerPolicySiriusId: string | null;
}

interface S1HourNetRow {
  hoursId: string;
  accountId: string;
  netCents: number;
  s1PolicyFamily: string;
}

interface EmployerPolicyInfo {
  employerId: string;
  employerSiriusId: string | null;
  employerName: string;
  policySiriusId: string | null;
  policyName: string | null;
}

function policyFromConfigSettings(
  cfg: HourlyAccountConfigInfo,
  codeById: Map<string, string>,
): CandidateStatusPolicy {
  const s = (cfg.settings ?? {}) as {
    billedEmploymentStatusIds?: string[];
    nonBilledEmploymentStatusIds?: string[];
  };
  const billedCodes = new Set<string>();
  const nonBilledCodes = new Set<string>();
  for (const id of s.billedEmploymentStatusIds ?? []) {
    const c = codeById.get(id);
    if (c) billedCodes.add(c);
  }
  for (const id of s.nonBilledEmploymentStatusIds ?? []) {
    const c = codeById.get(id);
    if (c) nonBilledCodes.add(c);
  }
  return { kind: "flat", billedCodes, nonBilledCodes };
}

async function loadReadOnlyContext(params: {
  fromYm: { year: number; month: number } | null;
  toYm: { year: number; month: number } | null;
}) {
  const statusRows = rowsOf<{ id: string; code: string; name: string }>(
    await db.execute(sql`SELECT id, code, name FROM options_employment_status`),
  );
  const statusCodeById = new Map(statusRows.map((r) => [r.id, normalizeStatusCode(r.code)]));

  // Check if s1_staging.id_map exists to identify S1 account nids 2457512 / 17602972.
  const idMapExistsRes = rowsOf<{ exists: boolean }>(
    await db.execute(sql`SELECT to_regclass('s1_staging.id_map') IS NOT NULL AS exists`),
  );
  const hasIdMap = Boolean(idMapExistsRes[0]?.exists);
  const s1AccountMap = new Map<number, string>();
  if (hasIdMap) {
    const acctRows = rowsOf<{ s1_id: string | number; s2_id: string }>(
      await db.execute(sql`
        SELECT s1_id, s2_id FROM s1_staging.id_map
         WHERE entity = 'account' AND s1_id IN (${S1_EMPLOYER_CONTRIB_ACCOUNT_NID}, ${S1_HWP_ACCOUNT_NID})
      `),
    );
    for (const r of acctRows) s1AccountMap.set(Number(r.s1_id), r.s2_id);
  }

  const hourlyConfigs = await resolveEnabledHourlyConfigs(s1AccountMap);

  // Employer → policy mapping (from employers.denorm_policy_id → policies).
  const employerPolicyRows = rowsOf<{
    employer_id: string;
    employer_sirius_id: string | null;
    employer_name: string;
    policy_sirius_id: string | null;
    policy_name: string | null;
  }>(
    await db.execute(sql`
      SELECT e.id AS employer_id,
             e.sirius_id AS employer_sirius_id,
             e.name AS employer_name,
             p.sirius_id AS policy_sirius_id,
             p.name AS policy_name
        FROM employers e
        LEFT JOIN policies p ON p.id = e.denorm_policy_id
    `),
  );
  const employerPolicyById = new Map<string, EmployerPolicyInfo>();
  const employersByPolicyCounts = new Map<string, { policySiriusId: string; policyName: string; employerCount: number }>();
  let employersWithPolicy = 0;
  for (const r of employerPolicyRows) {
    const polCode = r.policy_sirius_id ?? "UNASSIGNED";
    const polName = r.policy_name ?? "(no policy assigned)";
    if (r.policy_sirius_id) employersWithPolicy++;
    employerPolicyById.set(r.employer_id, {
      employerId: r.employer_id,
      employerSiriusId: r.employer_sirius_id,
      employerName: r.employer_name,
      policySiriusId: r.policy_sirius_id,
      policyName: r.policy_name,
    });
    const cur = employersByPolicyCounts.get(polCode);
    if (cur) cur.employerCount++;
    else employersByPolicyCounts.set(polCode, { policySiriusId: polCode, policyName: polName, employerCount: 1 });
  }

  // Load DC fund employer id if configured (never billed by bao-hourly).
  let dcFundEmployerId: string | null = null;
  try {
    const dcRes = rowsOf<{ value: unknown }>(
      await db.execute(sql`SELECT value FROM variables WHERE name = 'sitespecific_bao_dc_fund_employer_id' LIMIT 1`),
    );
    const val = dcRes[0]?.value;
    if (typeof val === "string" && val.trim()) dcFundEmployerId = val.trim();
  } catch {
    dcFundEmployerId = null;
  }

  // Load effective rates for ER and HWP accounts (sorted descending by effective_ymd).
  const targetAccountIds = [hourlyConfigs.er?.accountId, hourlyConfigs.hwp?.accountId].filter(
    (id): id is string => Boolean(id),
  );
  const ratesByEmployerAccount = new Map<string, EffectiveRateRecord[]>();
  const employersWithHwpRate = new Set<string>();
  if (targetAccountIds.length > 0) {
    const rateRows = rowsOf<{ employer_id: string; account_id: string; effective_ymd: string; rate: string }>(
      await db.execute(sql`
        SELECT employer_id, account_id, effective_ymd::text AS effective_ymd, rate::text AS rate
          FROM sitespecific_bao_employer_rates
         WHERE account_id IN (${sql.join(targetAccountIds.map((id) => sql`${id}`), sql`, `)})
         ORDER BY employer_id, account_id, effective_ymd DESC
      `),
    );
    for (const r of rateRows) {
      const rate = Number(r.rate);
      if (!Number.isFinite(rate)) continue;
      const key = `${r.employer_id}|${r.account_id}`;
      const list = ratesByEmployerAccount.get(key) ?? [];
      list.push({ effectiveYmd: r.effective_ymd.slice(0, 10), rate });
      ratesByEmployerAccount.set(key, list);
      if (hourlyConfigs.hwp && r.account_id === hourlyConfigs.hwp.accountId) {
        employersWithHwpRate.add(r.employer_id);
      }
    }
  }

  // Load migrated worker_hours rows (no worker_id or worker name selected).
  const fromFilter = params.fromYm
    ? sql`AND (wh.year * 100 + wh.month) >= ${params.fromYm.year * 100 + params.fromYm.month}`
    : sql``;
  const toFilter = params.toYm
    ? sql`AND (wh.year * 100 + wh.month) <= ${params.toYm.year * 100 + params.toYm.month}`
    : sql``;

  const hoursRowsRaw = rowsOf<{
    id: string;
    employer_id: string;
    year: number;
    month: number;
    day: number | null;
    hours: string | number | null;
    employment_status_id: string;
    status_code: string | null;
    status_name: string | null;
  }>(
    await db.execute(sql`
      SELECT wh.id,
             wh.employer_id,
             wh.year,
             wh.month,
             wh.day,
             wh.hours,
             wh.employment_status_id,
             es.code AS status_code,
             es.name AS status_name
        FROM worker_hours wh
        LEFT JOIN options_employment_status es ON es.id = wh.employment_status_id
       WHERE 1=1
         ${fromFilter}
         ${toFilter}
    `),
  );

  const hoursRows: HoursMonthRow[] = hoursRowsRaw.map((r) => ({
    hoursId: r.id,
    employerId: r.employer_id,
    year: Number(r.year),
    month: Number(r.month),
    day: Number(r.day ?? 1),
    hours: Number(r.hours ?? 0),
    statusId: r.employment_status_id,
    statusCode: normalizeStatusCode(r.status_code),
    statusName: r.status_name ?? r.status_code ?? "Unknown",
    employerPolicySiriusId: employerPolicyById.get(r.employer_id)?.policySiriusId ?? null,
  }));

  // Load S1 billed net per (hours_id, account_id): attributed bao-hourly bases
  // + unattributed s1-import rows on the employer's EA, matching bao-hourly's
  // own reader.
  const s1NetByHoursAccount = new Map<string, S1HourNetRow>();
  if (targetAccountIds.length > 0) {
    const ledgerRows = rowsOf<{
      hours_id: string;
      account_id: string;
      net_amount: string;
      s1_plugin_uuid: string | null;
    }>(
      await db.execute(sql`
        SELECT l.reference_id AS hours_id,
               ea.account_id,
               coalesce(sum(l.amount), 0)::text AS net_amount,
               max(
                 coalesce(
                   l.data->>'s1PluginUuid',
                   CASE
                     WHEN l.data ? 's1Json' AND left(trim(l.data->>'s1Json'), 1) = '{'
                     THEN (l.data->>'s1Json')::jsonb->'plugin'->>'uuid'
                     ELSE NULL
                   END
                 )
               ) AS s1_plugin_uuid
          FROM ledger l
          JOIN ledger_ea ea ON ea.id = l.ea_id
         WHERE l.reference_type = 'hour'
           AND l.reference_id IS NOT NULL
           AND ea.entity_type = 'employer'
           AND ea.account_id IN (${sql.join(targetAccountIds.map((id) => sql`${id}`), sql`, `)})
           AND (
             l.charge_plugin = ${S1_IMPORT_PLUGIN}
             OR (
               l.charge_plugin = ${S2_HOURLY_CHARGE_PLUGIN_ID}
               AND l.data->>'source' = 's1-migration'
             )
           )
         GROUP BY l.reference_id, ea.account_id
      `),
    );
    for (const r of ledgerRows) {
      const key = `${r.hours_id}|${r.account_id}`;
      s1NetByHoursAccount.set(key, {
        hoursId: r.hours_id,
        accountId: r.account_id,
        netCents: toCents(r.net_amount) ?? 0,
        s1PolicyFamily: r.s1_plugin_uuid ?? "unattributed",
      });
    }
  }

  return {
    statusCodeById,
    hourlyConfigs,
    employerPolicyById,
    employersByPolicy: [...employersByPolicyCounts.values()].sort(
      (a, b) => b.employerCount - a.employerCount || a.policySiriusId.localeCompare(b.policySiriusId),
    ),
    employersWithPolicy,
    dcFundEmployerId,
    ratesByEmployerAccount,
    employersWithHwpRate,
    hoursRows,
    s1NetByHoursAccount,
  };
}

function evaluateCandidateSet(params: {
  label: string;
  accounts: HourlyAccountKey[];
  policyByAccount: Partial<Record<HourlyAccountKey, CandidateStatusPolicy>>;
  ctx: Awaited<ReturnType<typeof loadReadOnlyContext>>;
}) {
  const agg = new HourlyImpactAggregator();
  const employersWithoutHwpInstanceMap = new Map<
    string,
    {
      employerId: string;
      employerSiriusId: string | null;
      employerName: string;
      policySiriusId: string | null;
      policyName: string | null;
      hasHwpRate: boolean;
      hwpStatusMonths: number;
      totalHours: number;
    }
  >();

  for (const acctKey of params.accounts) {
    const cfg = acctKey === "er" ? params.ctx.hourlyConfigs.er : params.ctx.hourlyConfigs.hwp;
    const policy = params.policyByAccount[acctKey];
    if (!cfg || !policy) continue;

    for (const h of params.ctx.hoursRows) {
      const s1Row = params.ctx.s1NetByHoursAccount.get(`${h.hoursId}|${cfg.accountId}`);
      const s1NetCents = s1Row?.netCents ?? 0;
      const s1PolicyFamily = s1Row?.s1PolicyFamily ?? "unattributed";
      const candidateBills = isStatusBilledByCandidate(
        policy,
        h.statusCode,
        h.employerPolicySiriusId,
      );
      const rates = params.ctx.ratesByEmployerAccount.get(`${h.employerId}|${cfg.accountId}`);
      const effectiveRate = lookupEffectiveRate(rates, ymdString(h.year, h.month, h.day));
      const isDc = params.ctx.dcFundEmployerId != null && h.employerId === params.ctx.dcFundEmployerId;

      const result = classifyHourlyImpactMonth({
        s1NetCents,
        candidateBills,
        hours: h.hours,
        effectiveRate,
        isDcFundEmployer: isDc,
      });

      agg.add({
        account: acctKey,
        statusCode: h.statusCode,
        statusName: h.statusName,
        s1PolicyFamily,
        yearMonth: ymString(h.year, h.month),
        hoursId: h.hoursId,
        hours: h.hours,
        s1NetCents,
        result,
      });

      if (acctKey === "hwp" && candidateBills && !isDc) {
        const polCode = (h.employerPolicySiriusId ?? "").trim().toUpperCase();
        if (!HWP_INSTANCE_POLICY_CODES.has(polCode)) {
          const info = params.ctx.employerPolicyById.get(h.employerId);
          const cur = employersWithoutHwpInstanceMap.get(h.employerId);
          if (cur) {
            cur.hwpStatusMonths++;
            cur.totalHours = Number((cur.totalHours + h.hours).toFixed(4));
          } else {
            employersWithoutHwpInstanceMap.set(h.employerId, {
              employerId: h.employerId,
              employerSiriusId: info?.employerSiriusId ?? null,
              employerName: info?.employerName ?? h.employerId,
              policySiriusId: info?.policySiriusId ?? null,
              policyName: info?.policyName ?? null,
              hasHwpRate: params.ctx.employersWithHwpRate.has(h.employerId),
              hwpStatusMonths: 1,
              totalHours: h.hours,
            });
          }
        }
      }
    }
  }

  const buckets = agg.getBuckets();
  return {
    label: params.label,
    totals: agg.getTotals(),
    bucketCount: buckets.length,
    buckets: buckets.map((b) => ({
      account: b.account,
      statusCode: b.statusCode,
      statusName: b.statusName,
      s1PolicyFamily: b.s1PolicyFamily,
      yearMonth: b.yearMonth,
      months: b.months,
      reversalRiskCount: b.reversalRiskCount,
      newChargeRiskCount: b.newChargeRiskCount,
      agreeCount: b.agreeCount,
      bothZeroCount: b.bothZeroCount,
      totalHours: b.totalHours,
      s1NetDollars: centsToDollars(b.s1NetCents),
      reversalRiskDollars: centsToDollars(b.reversalRiskCents),
      newChargeRiskDollars: centsToDollars(b.newChargeRiskCents),
      sampleHoursIds: b.sampleHoursIds,
    })),
    rawBuckets: buckets,
    employersWithoutHwpInstance: [...employersWithoutHwpInstanceMap.values()].sort(
      (a, b) => b.hwpStatusMonths - a.hwpStatusMonths || a.employerName.localeCompare(b.employerName),
    ),
  };
}

async function main() {
  const accountArg = (readArg("--account") ?? "all").toLowerCase();
  if (!["er", "hwp", "all"].includes(accountArg)) {
    throw new Error(`Invalid --account "${accountArg}": expected er, hwp, or all`);
  }
  const billedArg = readArg("--billed");
  const nonBilledArg = readArg("--non-billed");
  const fromYm = parseYearMonth(readArg("--from"), "--from");
  const toYm = parseYearMonth(readArg("--to"), "--to");
  const presetArg = readArg("--preset");
  const outDir = readArg("--out-dir") ?? "scratch/reports/hourly-status-impact";

  const ctx = await loadReadOnlyContext({ fromYm, toYm });

  mkdirSync(outDir, { recursive: true });
  const targetDesc = describeDatabaseTarget(resolveDatabaseUrl());

  const runPresets = (presets: readonly ImpactPresetName[]) => {
    const summaries: Array<Record<string, unknown>> = [];
    for (const preset of presets) {
      if (preset === "er-s1-policy" && ctx.employersWithPolicy === 0) {
        summaries.push({
          preset,
          skipped: true,
          reason: "No employer -> policy links exist in S2 (employers.denorm_policy_id is empty).",
        });
        continue;
      }

      let accounts: HourlyAccountKey[];
      let policyByAccount: Partial<Record<HourlyAccountKey, CandidateStatusPolicy>> = {};

      if (preset === "er-configured") {
        accounts = ["er"];
        if (ctx.hourlyConfigs.er) {
          policyByAccount.er = policyFromConfigSettings(ctx.hourlyConfigs.er, ctx.statusCodeById);
        }
      } else if (preset === "er-s1-policy") {
        accounts = ["er"];
        policyByAccount.er = { kind: "er_s1_policy" };
      } else if (preset === "hwp-assumed") {
        accounts = ["hwp"];
        policyByAccount.hwp = buildHwpPresetPolicy();
      } else if (preset === "hwp-cobra") {
        accounts = ["hwp"];
        policyByAccount.hwp = buildHwpPresetPolicy("COBRA");
      } else if (preset === "hwp-disability") {
        accounts = ["hwp"];
        policyByAccount.hwp = buildHwpPresetPolicy("DISABILITY");
      } else {
        accounts = ["hwp"];
        policyByAccount.hwp = buildHwpPresetPolicy("FMLA");
      }

      const evaluated = evaluateCandidateSet({ label: preset, accounts, policyByAccount, ctx });
      const jsonPath = join(outDir, `${preset}.json`);
      const csvPath = join(outDir, `${preset}.csv`);
      writeFileSync(
        jsonPath,
        JSON.stringify(
          {
            target: targetDesc,
            preset,
            from: fromYm ? ymString(fromYm.year, fromYm.month) : null,
            to: toYm ? ymString(toYm.year, toYm.month) : null,
            totals: evaluated.totals,
            employersByPolicy: ctx.employersByPolicy,
            employersWithoutHwpInstance: evaluated.employersWithoutHwpInstance,
            buckets: evaluated.buckets,
          },
          null,
          2,
        ) + "\n",
      );
      writeFileSync(csvPath, formatImpactBucketsCsv(evaluated.rawBuckets));
      summaries.push({
        preset,
        totals: evaluated.totals,
        employersWithoutHwpInstanceCount: evaluated.employersWithoutHwpInstance.length,
        jsonPath,
        csvPath,
      });
    }
    return summaries;
  };

  if (presetArg) {
    const presets: readonly ImpactPresetName[] =
      presetArg === "all-presets"
        ? ALL_IMPACT_PRESETS
        : ALL_IMPACT_PRESETS.includes(presetArg as ImpactPresetName)
          ? [presetArg as ImpactPresetName]
          : (() => {
              throw new Error(`Invalid --preset "${presetArg}"`);
            })();
    const summaries = runPresets(presets);
    console.log(
      JSON.stringify(
        {
          target: targetDesc,
          mode: "preset",
          employersByPolicy: ctx.employersByPolicy,
          summaries,
        },
        null,
        2,
      ),
    );
    return;
  }

  const accounts: HourlyAccountKey[] =
    accountArg === "all" ? ["er", "hwp"] : [accountArg as HourlyAccountKey];
  const hasCliOverride = billedArg !== undefined || nonBilledArg !== undefined;
  const cliPolicy: CandidateStatusPolicy | null = hasCliOverride
    ? {
        kind: "flat",
        billedCodes: parseStatusCodeList(billedArg),
        nonBilledCodes: parseStatusCodeList(nonBilledArg),
      }
    : null;

  const policyByAccount: Partial<Record<HourlyAccountKey, CandidateStatusPolicy>> = {};
  for (const acctKey of accounts) {
    const cfg = acctKey === "er" ? ctx.hourlyConfigs.er : ctx.hourlyConfigs.hwp;
    if (!cfg) continue;
    policyByAccount[acctKey] = cliPolicy ?? policyFromConfigSettings(cfg, ctx.statusCodeById);
  }

  const label = `impact-${accountArg}`;
  const evaluated = evaluateCandidateSet({ label, accounts, policyByAccount, ctx });
  const jsonPath = join(outDir, `${label}.json`);
  const csvPath = join(outDir, `${label}.csv`);

  writeFileSync(
    jsonPath,
    JSON.stringify(
      {
        target: targetDesc,
        account: accountArg,
        from: fromYm ? ymString(fromYm.year, fromYm.month) : null,
        to: toYm ? ymString(toYm.year, toYm.month) : null,
        totals: evaluated.totals,
        employersByPolicy: ctx.employersByPolicy,
        employersWithoutHwpInstance: evaluated.employersWithoutHwpInstance,
        buckets: evaluated.buckets,
      },
      null,
      2,
    ) + "\n",
  );
  writeFileSync(csvPath, formatImpactBucketsCsv(evaluated.rawBuckets));

  console.log(
    JSON.stringify(
      {
        target: targetDesc,
        account: accountArg,
        totals: evaluated.totals,
        employersByPolicy: ctx.employersByPolicy,
        employersWithoutHwpInstanceCount: evaluated.employersWithoutHwpInstance.length,
        jsonPath,
        csvPath,
      },
      null,
      2,
    ),
  );
}

main()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("report-hourly-status-impact failed:", err);
    await pool.end().catch(() => undefined);
    process.exit(1);
  });
