import "./lib/script-bootstrap";
/**
 * Read-only decision-impact report for BAO hourly billing status settings
 * (Employer Contributions and Hospitality Workforce Partnership).
 *
 * Streams one employer at a time (hitting `ledger_ea_id_statement_ymd_idx` per
 * employer EA and paging `worker_hours` in 5,000-row keyset batches) so memory
 * stays bounded even on full production datasets.
 *
 * Writes NOTHING to the database. Outputs JSON and CSV summaries to `--out-dir`
 * and prints a concise summary to stdout. Never emits worker names or personal
 * identifiers; caps sample hours IDs at 10 per bucket.
 *
 * Usage:
 *   npx tsx components/sitespecific.bao.s1migration/scripts/s1-migration/report-hourly-status-impact.ts \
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

const HOURS_BATCH_SIZE = 5000;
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

interface S1HourNetEntry {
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

interface EmployerWithoutHwpRow {
  employerId: string;
  employerSiriusId: string | null;
  employerName: string;
  policySiriusId: string | null;
  policyName: string | null;
  hasHwpRate: boolean;
  hwpStatusMonths: number;
  totalHours: number;
}

interface CandidateRunState {
  label: string;
  preset?: ImpactPresetName;
  skippedReason?: string;
  accounts: HourlyAccountKey[];
  policyByAccount: Partial<Record<HourlyAccountKey, CandidateStatusPolicy>>;
  agg: HourlyImpactAggregator;
  employersWithoutHwpInstance: Map<string, EmployerWithoutHwpRow>;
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

async function loadSmallMetadata() {
  const statusRows = rowsOf<{ id: string; code: string; name: string }>(
    await db.execute(sql`SELECT id, code, name FROM options_employment_status`),
  );
  const statusById = new Map(
    statusRows.map((r) => [r.id, { code: normalizeStatusCode(r.code), name: r.name }]),
  );
  const statusCodeById = new Map(statusRows.map((r) => [r.id, normalizeStatusCode(r.code)]));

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
       ORDER BY e.id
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

  const targetAccountIds = [hourlyConfigs.er?.accountId, hourlyConfigs.hwp?.accountId].filter(
    (id): id is string => Boolean(id),
  );
  const ratesByEmployerAccount = new Map<string, EffectiveRateRecord[]>();
  const employersWithHwpRate = new Set<string>();
  const easByEmployer = new Map<string, Array<{ eaId: string; accountId: string }>>();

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

    const eaRows = rowsOf<{ id: string; entity_id: string; account_id: string }>(
      await db.execute(sql`
        SELECT id, entity_id, account_id
          FROM ledger_ea
         WHERE entity_type = 'employer'
           AND account_id IN (${sql.join(targetAccountIds.map((id) => sql`${id}`), sql`, `)})
      `),
    );
    for (const r of eaRows) {
      const list = easByEmployer.get(r.entity_id) ?? [];
      list.push({ eaId: r.id, accountId: r.account_id });
      easByEmployer.set(r.entity_id, list);
    }
  }

  return {
    statusById,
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
    easByEmployer,
  };
}

async function loadEmployerS1HourNets(
  eas: ReadonlyArray<{ eaId: string; accountId: string }>,
): Promise<Map<string, S1HourNetEntry>> {
  const out = new Map<string, S1HourNetEntry>();
  if (eas.length === 0) return out;
  const accountByEa = new Map(eas.map((e) => [e.eaId, e.accountId]));
  const eaIds = eas.map((e) => e.eaId);

  const ledgerRows = rowsOf<{
    hours_id: string;
    ea_id: string;
    net_amount: string;
    s1_plugin_uuid: string | null;
  }>(
    await db.execute(sql`
      SELECT l.reference_id AS hours_id,
             l.ea_id,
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
       WHERE l.ea_id IN (${sql.join(eaIds.map((id) => sql`${id}`), sql`, `)})
         AND l.reference_type = 'hour'
         AND l.reference_id IS NOT NULL
         AND (
           l.charge_plugin = ${S1_IMPORT_PLUGIN}
           OR (
             l.charge_plugin = ${S2_HOURLY_CHARGE_PLUGIN_ID}
             AND l.data->>'source' = 's1-migration'
           )
         )
       GROUP BY l.reference_id, l.ea_id
    `),
  );

  for (const r of ledgerRows) {
    const accountId = accountByEa.get(r.ea_id);
    if (!accountId) continue;
    out.set(`${r.hours_id}|${accountId}`, {
      netCents: toCents(r.net_amount) ?? 0,
      s1PolicyFamily: r.s1_plugin_uuid ?? "unattributed",
    });
  }
  return out;
}

async function streamEmployers(params: {
  meta: Awaited<ReturnType<typeof loadSmallMetadata>>;
  runs: CandidateRunState[];
  fromYm: { year: number; month: number } | null;
  toYm: { year: number; month: number } | null;
}) {
  const { meta, runs, fromYm, toYm } = params;
  const activeRuns = runs.filter((r) => !r.skippedReason);
  if (activeRuns.length === 0) return;

  const fromFilter = fromYm
    ? sql`AND (wh.year * 100 + wh.month) >= ${fromYm.year * 100 + fromYm.month}`
    : sql``;
  const toFilter = toYm
    ? sql`AND (wh.year * 100 + wh.month) <= ${toYm.year * 100 + toYm.month}`
    : sql``;

  const employerIdRows = rowsOf<{ employer_id: string }>(
    await db.execute(sql`
      SELECT DISTINCT wh.employer_id
        FROM worker_hours wh
       WHERE 1=1
         ${fromFilter}
         ${toFilter}
       ORDER BY wh.employer_id
    `),
  );

  let employersProcessed = 0;
  let hoursProcessed = 0;

  for (const { employer_id: employerId } of employerIdRows) {
    const empInfo = meta.employerPolicyById.get(employerId);
    const employerPolicySiriusId = empInfo?.policySiriusId ?? null;
    const isDc = meta.dcFundEmployerId != null && employerId === meta.dcFundEmployerId;
    const empEas = meta.easByEmployer.get(employerId) ?? [];
    const s1NetMap = await loadEmployerS1HourNets(empEas);

    let lastId = "";
    while (true) {
      const batch = rowsOf<{
        id: string;
        year: number;
        month: number;
        day: number | null;
        hours: string | number | null;
        employment_status_id: string;
      }>(
        await db.execute(sql`
          SELECT wh.id,
                 wh.year,
                 wh.month,
                 wh.day,
                 wh.hours,
                 wh.employment_status_id
            FROM worker_hours wh
           WHERE wh.employer_id = ${employerId}
             AND wh.id > ${lastId}
             ${fromFilter}
             ${toFilter}
           ORDER BY wh.id
           LIMIT ${HOURS_BATCH_SIZE}
        `),
      );
      if (batch.length === 0) break;
      lastId = batch[batch.length - 1].id;

      for (const row of batch) {
        hoursProcessed++;
        const year = Number(row.year);
        const month = Number(row.month);
        const day = Number(row.day ?? 1);
        const hours = Number(row.hours ?? 0);
        const st = meta.statusById.get(row.employment_status_id);
        const statusCode = st?.code ?? "";
        const statusName = st?.name ?? (statusCode || "Unknown");
        const asOfYmd = ymdString(year, month, day);
        const ym = ymString(year, month);

        for (const run of activeRuns) {
          for (const acctKey of run.accounts) {
            const cfg = acctKey === "er" ? meta.hourlyConfigs.er : meta.hourlyConfigs.hwp;
            const policy = run.policyByAccount[acctKey];
            if (!cfg || !policy) continue;

            const s1Row = s1NetMap.get(`${row.id}|${cfg.accountId}`);
            const s1NetCents = s1Row?.netCents ?? 0;
            const s1PolicyFamily = s1Row?.s1PolicyFamily ?? "unattributed";
            const candidateBills = isStatusBilledByCandidate(
              policy,
              statusCode,
              employerPolicySiriusId,
            );
            const rates = meta.ratesByEmployerAccount.get(`${employerId}|${cfg.accountId}`);
            const effectiveRate = lookupEffectiveRate(rates, asOfYmd);

            const result = classifyHourlyImpactMonth({
              s1NetCents,
              candidateBills,
              hours,
              effectiveRate,
              isDcFundEmployer: isDc,
            });

            run.agg.add({
              account: acctKey,
              statusCode,
              statusName,
              s1PolicyFamily,
              yearMonth: ym,
              hoursId: row.id,
              hours,
              s1NetCents,
              result,
            });

            if (acctKey === "hwp" && candidateBills && !isDc) {
              const polCode = (employerPolicySiriusId ?? "").trim().toUpperCase();
              if (!HWP_INSTANCE_POLICY_CODES.has(polCode)) {
                const cur = run.employersWithoutHwpInstance.get(employerId);
                if (cur) {
                  cur.hwpStatusMonths++;
                  cur.totalHours = Number((cur.totalHours + hours).toFixed(4));
                } else {
                  run.employersWithoutHwpInstance.set(employerId, {
                    employerId,
                    employerSiriusId: empInfo?.employerSiriusId ?? null,
                    employerName: empInfo?.employerName ?? employerId,
                    policySiriusId: empInfo?.policySiriusId ?? null,
                    policyName: empInfo?.policyName ?? null,
                    hasHwpRate: meta.employersWithHwpRate.has(employerId),
                    hwpStatusMonths: 1,
                    totalHours: hours,
                  });
                }
              }
            }
          }
        }
      }

      if (batch.length < HOURS_BATCH_SIZE) break;
    }

    employersProcessed++;
    if (employersProcessed % 25 === 0 || employersProcessed === employerIdRows.length) {
      console.error(
        `[impact-report] streamed ${employersProcessed}/${employerIdRows.length} employers (${hoursProcessed} hours rows)`,
      );
    }
  }
}

function buildRunStates(params: {
  meta: Awaited<ReturnType<typeof loadSmallMetadata>>;
  presetArg: string | undefined;
  accountArg: string;
  billedArg: string | undefined;
  nonBilledArg: string | undefined;
}): CandidateRunState[] {
  const { meta, presetArg, accountArg, billedArg, nonBilledArg } = params;

  if (presetArg) {
    const presets: readonly ImpactPresetName[] =
      presetArg === "all-presets"
        ? ALL_IMPACT_PRESETS
        : ALL_IMPACT_PRESETS.includes(presetArg as ImpactPresetName)
          ? [presetArg as ImpactPresetName]
          : (() => {
              throw new Error(`Invalid --preset "${presetArg}"`);
            })();

    return presets.map((preset) => {
      if (preset === "er-s1-policy" && meta.employersWithPolicy === 0) {
        return {
          label: preset,
          preset,
          skippedReason: "No employer -> policy links exist in S2 (employers.denorm_policy_id is empty).",
          accounts: ["er"],
          policyByAccount: {},
          agg: new HourlyImpactAggregator(),
          employersWithoutHwpInstance: new Map(),
        };
      }

      let accounts: HourlyAccountKey[];
      const policyByAccount: Partial<Record<HourlyAccountKey, CandidateStatusPolicy>> = {};

      if (preset === "er-configured") {
        accounts = ["er"];
        if (meta.hourlyConfigs.er) {
          policyByAccount.er = policyFromConfigSettings(meta.hourlyConfigs.er, meta.statusCodeById);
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

      return {
        label: preset,
        preset,
        accounts,
        policyByAccount,
        agg: new HourlyImpactAggregator(),
        employersWithoutHwpInstance: new Map(),
      };
    });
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
    const cfg = acctKey === "er" ? meta.hourlyConfigs.er : meta.hourlyConfigs.hwp;
    if (!cfg) continue;
    policyByAccount[acctKey] = cliPolicy ?? policyFromConfigSettings(cfg, meta.statusCodeById);
  }

  return [
    {
      label: `impact-${accountArg}`,
      accounts,
      policyByAccount,
      agg: new HourlyImpactAggregator(),
      employersWithoutHwpInstance: new Map(),
    },
  ];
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

  const meta = await loadSmallMetadata();
  const runs = buildRunStates({ meta, presetArg, accountArg, billedArg, nonBilledArg });

  await streamEmployers({ meta, runs, fromYm, toYm });

  mkdirSync(outDir, { recursive: true });
  const targetDesc = describeDatabaseTarget(resolveDatabaseUrl());
  const summaries: Array<Record<string, unknown>> = [];

  for (const run of runs) {
    if (run.skippedReason) {
      summaries.push({
        preset: run.preset ?? run.label,
        skipped: true,
        reason: run.skippedReason,
      });
      continue;
    }

    const rawBuckets = run.agg.getBuckets();
    const totals = run.agg.getTotals();
    const employersWithoutHwpInstance = [...run.employersWithoutHwpInstance.values()].sort(
      (a, b) => b.hwpStatusMonths - a.hwpStatusMonths || a.employerName.localeCompare(b.employerName),
    );
    const jsonPath = join(outDir, `${run.label}.json`);
    const csvPath = join(outDir, `${run.label}.csv`);

    writeFileSync(
      jsonPath,
      JSON.stringify(
        {
          target: targetDesc,
          ...(run.preset ? { preset: run.preset } : { account: accountArg }),
          from: fromYm ? ymString(fromYm.year, fromYm.month) : null,
          to: toYm ? ymString(toYm.year, toYm.month) : null,
          totals,
          employersByPolicy: meta.employersByPolicy,
          employersWithoutHwpInstance,
          buckets: rawBuckets.map((b) => ({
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
        },
        null,
        2,
      ) + "\n",
    );
    writeFileSync(csvPath, formatImpactBucketsCsv(rawBuckets));

    summaries.push({
      ...(run.preset ? { preset: run.preset } : { label: run.label }),
      totals,
      employersWithoutHwpInstanceCount: employersWithoutHwpInstance.length,
      jsonPath,
      csvPath,
    });
  }

  if (presetArg) {
    console.log(
      JSON.stringify(
        {
          target: targetDesc,
          mode: "preset",
          employersByPolicy: meta.employersByPolicy,
          summaries,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      JSON.stringify(
        {
          target: targetDesc,
          account: accountArg,
          employersByPolicy: meta.employersByPolicy,
          ...summaries[0],
        },
        null,
        2,
      ),
    );
  }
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
