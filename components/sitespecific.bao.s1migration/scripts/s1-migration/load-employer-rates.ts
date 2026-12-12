import { isImportOnlyCheck } from "./lib/script-bootstrap";
/**
 * S1 → S2 migration: per-employer hourly rate history → sitespecific_bao_employer_rates.
 *
 * Why: S2's hourly billing (bao-hourly charge plugin + monthly-hours wizard)
 * looks rates up from sitespecific_bao_employer_rates (per employer, per
 * ledger account, effective-dated). Nothing else populates it — without this
 * loader every post-cutover hours row logs "no effective rate — skipping"
 * and silently creates NO charge.
 *
 * S1 source (confirmed on prod MariaDB 2026-08-09): the shop node's
 * field_sirius_json blob carries per-employer rate schedules keyed by S1
 * charge-plugin-instance uuid —
 *   { "charge_plugins": { "settings": {
 *       "<uuid>": { "rates": { "history": [
 *           { "rate": "6.50", "date": "2025-07-01", "ts": 1751353200 }, ... ] } } } } }
 * Future-dated entries (negotiated increases out to 2028) are real and must
 * import as-is — getEffectiveRate selects as-of the work date.
 *
 * Which uuids are HOURLY (the ruling, derived empirically 2026-08-09 by
 * reconciling every per-shop JSON entry against the S1 UI rate-history report
 * export — 679 rows / 131 employers, every report row accounted for):
 *   - The uuid → plugin-type definitions live on POLICY nodes
 *     (sirius_json_definition → charge_plugins.items). Older instance
 *     generations were deleted/recreated over time; shop settings keep rate
 *     history under the ORPHANED old uuids, so the allow-list must include
 *     them, in precedence order (earlier wins a same-date cross-uuid tie —
 *     validated against the report's own winners):
 *       54a9b912… (Health Fund hourly, dominant orphan generation)
 *       8a1da7c9… ("Hourly Employers" / hourly_by_employer — the LIVE item)
 *       0f5c5277… (older orphan generation)
 *       dbf243fa… (older orphan generation)
 *       e367c62c… ("Hourly Employer Contributions" / plugin "hourly", other
 *                  policy family — report includes it; loses same-date ties)
 *   - EXCLUDED (monthly-type instances, absent from the rate report):
 *     029b60bf…, 13c01f95… (Monthly Kaiser), 059a34c0…, d1a35aeb…, and any
 *     unknown uuid (counted, never imported).
 *
 * Target account: the ONE enabled bao-hourly charge config's account
 * (fund config: "BAO Hourly" → Health Fund - Employer Contributions).
 * Resolved at runtime from plugin_configs + charge subsidiary — the loader
 * aborts unless exactly one enabled bao-hourly config exists, because that
 * config's account is precisely where getEffectiveRate will look.
 *
 * Per staged grievance_shop row:
 *   1. Parse field_sirius_json → charge_plugins.settings (absent → counted).
 *   2. Collect history entries from allow-listed uuids; validate date + rate.
 *   3. Winner per (shop, effective date): uuid precedence (counted when it
 *      actually resolves a differing-rate tie). Identical duplicates dedupe
 *      silently. Same-uuid same-date differing rates = S1 self-inconsistent →
 *      whole-shop reject (rule/fix in S1, never guess a rate).
 *   4. Resolve shop nid → S2 employer (id_map "employer"; stubs unmapped).
 *   5. TRUE DIFF (Task 293 sync) via storage.baoEmployerRates — missing rows
 *      create, migration-owned rows with drifted rates update, migration-
 *      owned rows whose effective DATE vanished from S1 delete; foreign
 *      (operator-entered) rows are NEVER overwritten (reject) or deleted.
 *   6. Verify: re-read every ok shop's rows — each winning (date, rate)
 *      present with a numerically equal rate AND no stale migration-owned
 *      date remains.
 *
 * Sync semantics (Task 293 — RUNBOOK §10): RECONCILING.
 *   - Anchor id_map entity `employer-rate` (s1_id = shop nid, s2_id =
 *     employer id) — written after a shop's rates loaded cleanly.
 *   - Consumed fingerprint = targeted hash of the WINNING entries
 *     ({date, rate, uuid}, date-sorted) — a policy edit elsewhere in the
 *     shop JSON does not reprocess this loader.
 *   - An unchanged fingerprint skips only after a target-state read proves
 *     every desired row still exists and no stale migration row remains.
 *   - Deletion sweep: a shop whose hourly rate history VANISHED (or whose
 *     node was deleted in S1) has its migration-owned rate rows deleted.
 *     Unparseable JSON keeps the shop in the source set — never sweep over a
 *     parse failure.
 *
 * Ordering: AFTER load-employers (employer id_map) and after bootstrap-target
 * has seeded the BAO Hourly config + Employer Contributions account.
 *
 * Reject classes (fatal unless explicitly allowed via --allow-rejects):
 *   bad_json             — field_sirius_json present but unparseable (whole shop)
 *   shop_unmapped        — no (non-stub) employer id_map row (whole shop)
 *   bad_date             — entry date not a valid YYYY-MM-DD (entry skipped)
 *   bad_rate             — entry rate not a valid decimal (entry skipped;
 *                          leading-dot decimals like ".14" are valid; confirmed
 *                          S1 typos must be explicitly listed by (shopNid, uuid,
 *                          date) in ALLOWED_BAD_RATE_ENTRIES rather than
 *                          blanket-allowing bad_rate)
 *   rate_conflict        — same uuid, same date, different rates (whole shop;
 *                          known: 1 prod shop — fix in S1 or allow explicitly)
 *   rate_exists_foreign  — a non-migration row occupies (employer, account,
 *                          date) with a different rate (entry skipped)
 *   rate_write_failed    — storage write failed (sanitized code only; whole shop)
 *   rate_delete_failed   — reconcile delete failed (sanitized code only; whole shop)
 *
 * Output is AGGREGATES ONLY — safe inside the HIPAA boundary (nids are node
 * ids, rates are employer billing config, consistent with sibling loaders).
 *
 * Usage:
 *   npx tsx scripts/s1-migration/load-employer-rates.ts [--dry-run]
 *       [--force-reconcile] [--allow-rejects a,b] [--allow-findings k1,k2]
 */
import { storage } from "../../../../server/storage/database";
import { withNotificationsSuppressed } from "../../../../server/middleware/request-context";
import { ensureStagingSchema, recordRun } from "./lib/staging";
import { ensureIdMap, getMappings, putMapping, advanceFingerprints } from "./lib/idmap";
import { RejectLog, loadStaged, toYmd, throttleStorageOpLogs } from "./lib/loader-utils";
import { makeProgressLogger } from "./lib/progress";
import {
  buildLoaderResult,
  classifyRow,
  contentHashOf,
  emitLoaderResult,
  emptySummary,
  loaderExitCode,
  parseAllowedFindings,
  parseForceReconcile,
  sweepDeletions,
} from "./lib/sync";
import {
  ALLOWED_BAD_RATE_ENTRIES,
  ER_HOURLY_RATE_UUIDS,
  HWP_HOURLY_RATE_UUIDS,
  buildEmployerRateSnapshot,
  checkFamilyZeroLoadedGuard,
  employerRatesMatchDesired,
  extractShopHourlyRatesForFamily,
  parseRate,
} from "./lib/employer-rate-sync";
import { resolveEnabledHourlyConfigs } from "./lib/category-accounts";
import {
  S1_EMPLOYER_CONTRIB_ACCOUNT_NID,
  S1_HWP_ACCOUNT_NID,
} from "./lib/s1-charge-attribution";
import { resolveDatabaseUrl, describeDatabaseTarget } from "../../../../shared/database-url";

const DRY_RUN = process.argv.includes("--dry-run");
const LOADER = "t-employer-rates";
const ID_MAP_ENTITY_ER = "employer-rate";
const ID_MAP_ENTITY_HWP = "employer-rate-hwp";
/** BUMP whenever transform logic changes so unchanged S1 rows reprocess. */
const LOGIC_VERSION = 3;
const ALLOWED_REJECTS: string[] = (() => {
  const i = process.argv.indexOf("--allow-rejects");
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1].split(",").map((s) => s.trim()).filter(Boolean) : [];
})();
const FORCE_RECONCILE = parseForceReconcile();
const ALLOWED_FINDINGS = parseAllowedFindings();

/** Whole-shop fatal reasons — advance/verify skip exactly these. Entry-level
 * annotations (bad_date/bad_rate/rate_exists_foreign) also block advance so
 * the shop keeps reprocessing until fixed or ruled. */
const ADVANCE_BLOCKERS = [
  "bad_json",
  "shop_unmapped",
  "bad_date",
  "bad_rate",
  "rate_conflict",
  "rate_exists_foreign",
  "rate_write_failed",
  "rate_delete_failed",
] as const;

interface HourlyRateFamilyTarget {
  family: "er" | "hwp";
  accountId: string;
  configName: string | null;
  idMapEntity: string;
  allowedUuids: readonly string[];
}

/**
 * Resolve enabled global `bao-hourly` charge configs per account (Employer
 * Contributions required; Hospitality Workforce Partnership loaded whenever
 * configured). Aborts on ambiguous per-account configs or missing ER config.
 */
async function resolveHourlyTargets(): Promise<{
  er: HourlyRateFamilyTarget;
  hwp: HourlyRateFamilyTarget | null;
}> {
  const accountMappings = await getMappings("account", [
    S1_EMPLOYER_CONTRIB_ACCOUNT_NID,
    S1_HWP_ACCOUNT_NID,
  ]);
  const s1AccountMap = new Map<number, string>();
  for (const [nid, info] of accountMappings) s1AccountMap.set(nid, info.s2Id);

  const resolved = await resolveEnabledHourlyConfigs(s1AccountMap);
  if (resolved.ambiguousAccounts.length > 0) {
    console.error(
      `FAIL: multiple enabled global bao-hourly charge configs target the same account(s): ${resolved.ambiguousAccounts.join(", ")}.`,
    );
    process.exit(1);
  }
  if (!resolved.er) {
    console.error(
      `FAIL: expected an enabled global bao-hourly charge config for Employer Contributions (enabledCount=${resolved.enabledCount}). ` +
        `Configure the bao-hourly charge config on the target first.`,
    );
    process.exit(1);
  }
  if (resolved.hwp && resolved.hwp.accountId === resolved.er.accountId) {
    console.error(
      `FAIL: Employer Contributions and HWP bao-hourly configs resolved to the same account (${resolved.er.accountId}).`,
    );
    process.exit(1);
  }
  return {
    er: {
      family: "er",
      accountId: resolved.er.accountId,
      configName: resolved.er.name,
      idMapEntity: ID_MAP_ENTITY_ER,
      allowedUuids: ER_HOURLY_RATE_UUIDS,
    },
    hwp: resolved.hwp
      ? {
          family: "hwp",
          accountId: resolved.hwp.accountId,
          configName: resolved.hwp.name,
          idMapEntity: ID_MAP_ENTITY_HWP,
          allowedUuids: HWP_HOURLY_RATE_UUIDS,
        }
      : null,
  };
}

function parseShopJson(fields: Record<string, unknown>): { json: unknown; present: boolean; parseError: boolean } {
  // Production stages field_sirius_json as an object ({value, ...}); tolerate
  // a scalar-staged shape too (same tolerance as load-hours).
  const raw = fields["field_sirius_json"] as { value?: unknown } | string | undefined;
  let v: unknown = typeof raw === "object" && raw !== null && "value" in raw ? raw.value : raw;
  if (v == null) return { json: null, present: false, parseError: false };
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return { json: null, present: true, parseError: true };
    }
  }
  return { json: v, present: true, parseError: false };
}

interface FamilyRunResult {
  report: Record<string, unknown>;
  verifyFailures: number;
  findings: Awaited<ReturnType<typeof sweepDeletions>>["findings"];
}

async function runFamilyLoad(
  target: HourlyRateFamilyTarget,
  shops: Awaited<ReturnType<typeof loadStaged>>,
  rejects: RejectLog,
  summary: ReturnType<typeof emptySummary>,
  progress: ReturnType<typeof makeProgressLogger>,
): Promise<FamilyRunResult> {
  const { accountId, configName, idMapEntity, allowedUuids, family } = target;
  const familyReport: Record<string, unknown> = {
    family,
    accountId,
    chargeConfigName: configName,
    idMapEntity,
  };
  let fastPathSkips = 0;
  const pendingAdvance: Array<{ s1Id: number; fingerprint: string | null }> = [];
  const verifyFailedNids = new Set<number>();

  // ── Pass 1: parse + collect winning entries per shop ─────────────────────
  type ShopRates = {
    nid: number;
    entries: Array<{ date: string; rate: string; uuid: string; ts: unknown }>;
  };
  const withRates: ShopRates[] = [];
  const sourceNids = new Set<number>();
  let shopsWithJson = 0;
  let shopsWithoutRates = 0;
  let entriesSeen = 0;
  let entriesOtherUuid = 0;
  let entriesDeduped = 0;
  let tiesResolvedByPrecedence = 0;
  let badRates = 0;
  let badRatesAllowListed = 0;

  for (const s of shops) {
    const { json, present, parseError } = parseShopJson(s.fields);
    if (!present) continue;
    shopsWithJson++;
    if (parseError) {
      rejects.add("bad_json", { nid: s.nid, family }, s.nid);
      sourceNids.add(s.nid);
      continue;
    }
    const settings = (json as any)?.charge_plugins?.settings;
    if (settings == null || typeof settings !== "object") {
      shopsWithoutRates++;
      continue;
    }

    const extracted = extractShopHourlyRatesForFamily({
      shopNid: s.nid,
      settings: settings as Record<string, unknown>,
      allowedUuids,
      toYmd,
      parseRate,
      allowedBadRates: ALLOWED_BAD_RATE_ENTRIES,
    });
    entriesSeen += extracted.entriesSeen;
    entriesOtherUuid += extracted.entriesOtherUuid;
    entriesDeduped += extracted.entriesDeduped;
    tiesResolvedByPrecedence += extracted.tiesResolvedByPrecedence;
    badRates += extracted.badRates;
    badRatesAllowListed += extracted.badRatesAllowListed;
    for (const rj of extracted.rejects) {
      rejects.add(rj.reason, { ...rj.detail, family }, s.nid);
    }

    if (extracted.sawAny || extracted.shopRejected) sourceNids.add(s.nid);
    if (extracted.shopRejected) continue;
    if (!extracted.sawAny) {
      shopsWithoutRates++;
      continue;
    }
    if (extracted.entries.length > 0) withRates.push({ nid: s.nid, entries: extracted.entries });
  }

  familyReport.shopsWithJson = shopsWithJson;
  familyReport.shopsWithRates = withRates.length;
  familyReport.shopsWithoutRates = shopsWithoutRates;
  familyReport.entriesSeen = entriesSeen;
  familyReport.entriesNonHourlySkipped = entriesOtherUuid;
  familyReport.entriesDeduped = entriesDeduped;
  familyReport.tiesResolvedByPrecedence = tiesResolvedByPrecedence;
  familyReport.badRates = badRates;
  familyReport.badRatesAllowListed = badRatesAllowListed;

  // ── Batched employer + anchor resolution ─────────────────────────────────
  const employerMap = await getMappings("employer", withRates.map((s) => s.nid));
  const anchorMap = await getMappings(idMapEntity, withRates.map((s) => s.nid));

  // ── Pass 2: classify + diff + write ──────────────────────────────────────
  progress.phase(`${family}:write`, withRates.length);
  let created = 0;
  let updated = 0;
  let adopted = 0;
  let removed = 0;
  let degradedFastPaths = 0;
  const perYear: Record<string, number> = {};
  const okShops: Array<{
    nid: number;
    employerId: string;
    entries: Array<{ date: string; rate: string }>;
    desiredDates: Set<string>;
  }> = [];

  for (const shop of withRates) {
    progress.add(1);
    const emp = employerMap.get(shop.nid);
    if (!emp || emp.stub) {
      rejects.add("shop_unmapped", { nid: shop.nid, family, stub: emp?.stub ?? false }, shop.nid);
      continue;
    }

    const fp = contentHashOf({
      employer: emp.s2Id,
      accountId,
      entries: shop.entries.map((e) => ({ date: e.date, rate: e.rate, uuid: e.uuid })),
    });
    const mapping = anchorMap.get(shop.nid);
    if (classifyRow(mapping, fp, LOGIC_VERSION, FORCE_RECONCILE) === "unchanged") {
      const existing = DRY_RUN
        ? []
        : await storage.baoEmployerRates.list({
            employerId: emp.s2Id,
            accountId,
          });
      if (DRY_RUN || employerRatesMatchDesired(existing, shop.entries)) {
        summary.unchanged++;
        fastPathSkips++;
        continue;
      }
      degradedFastPaths++;
    }

    for (const e of shop.entries) perYear[e.date.slice(0, 4)] = (perYear[e.date.slice(0, 4)] ?? 0) + 1;

    if (DRY_RUN) {
      created += shop.entries.length;
      if (mapping) summary.updated++;
      else summary.created++;
      okShops.push({
        nid: shop.nid,
        employerId: emp.s2Id,
        entries: shop.entries,
        desiredDates: new Set(shop.entries.map((e) => e.date)),
      });
      continue;
    }

    try {
      const existing = await storage.baoEmployerRates.list({ employerId: emp.s2Id, accountId });
      const byYmd = new Map(existing.map((r) => [r.effectiveYmd, r]));
      const desiredDates = new Set(shop.entries.map((e) => e.date));
      const toWrite: Array<{ date: string; rate: string; uuid: string; ts: unknown; isUpdate: boolean }> = [];
      let entryRejected = false;

      for (const e of shop.entries) {
        const cur = byYmd.get(e.date);
        if (!cur) {
          toWrite.push({ ...e, isUpdate: false });
          continue;
        }
        if (Number(cur.rate) === Number(e.rate)) {
          adopted++;
          continue;
        }
        if ((cur.data as any)?.source === "s1-migration") {
          toWrite.push({ ...e, isUpdate: true });
        } else {
          rejects.add("rate_exists_foreign", { nid: shop.nid, family, date: e.date }, shop.nid);
          entryRejected = true;
        }
      }

      const toDelete = existing.filter(
        (r) => (r.data as any)?.source === "s1-migration" && !desiredDates.has(r.effectiveYmd),
      );

      if (toWrite.length > 0) {
        await withNotificationsSuppressed(() =>
          storage.baoEmployerRates.bulkUpsert(
            toWrite.map((e) => ({
              employerId: emp.s2Id,
              accountId,
              rate: e.rate,
              effectiveYmd: e.date,
              sourceId: null,
              data: { source: "s1-migration", s1ShopNid: shop.nid, s1PluginUuid: e.uuid, s1Ts: e.ts },
            })),
          ),
        );
        created += toWrite.filter((e) => !e.isUpdate).length;
        updated += toWrite.filter((e) => e.isUpdate).length;
      }
      for (const r of toDelete) {
        const ok = await withNotificationsSuppressed(() => storage.baoEmployerRates.delete(r.id));
        if (!ok) {
          rejects.add("rate_delete_failed", { nid: shop.nid, family, date: r.effectiveYmd }, shop.nid);
        } else {
          removed++;
        }
      }

      const wrote = toWrite.length > 0 || toDelete.length > 0;
      if (mapping) {
        if (wrote) summary.updated++;
        else summary.unchanged++;
      } else {
        summary.created++;
        await putMapping(idMapEntity, shop.nid, emp.s2Id, {
          stub: false,
          loader: LOADER,
          fingerprint: fp,
          logicVersion: LOGIC_VERSION,
        });
      }
      if (mapping) pendingAdvance.push({ s1Id: shop.nid, fingerprint: fp });

      okShops.push({
        nid: shop.nid,
        employerId: emp.s2Id,
        entries: entryRejected
          ? shop.entries.filter((e) => {
              const cur = byYmd.get(e.date);
              return !cur || Number(cur.rate) === Number(e.rate) || (cur.data as any)?.source === "s1-migration";
            })
          : shop.entries,
        desiredDates,
      });
    } catch (err) {
      const code = err instanceof Error ? err.constructor.name : "unknown";
      rejects.add("rate_write_failed", { nid: shop.nid, family, code }, shop.nid);
    }
  }

  familyReport.ratesCreated = created;
  familyReport.ratesUpdated = updated;
  familyReport.ratesAdopted = adopted;
  familyReport.ratesRemoved = removed;
  familyReport.employersLoaded = okShops.length;
  familyReport.expectedRateRows = withRates.reduce((total, shop) => total + shop.entries.length, 0);
  familyReport.entriesPerYear = perYear;
  familyReport.fastPathSkips = fastPathSkips;
  familyReport.degradedFastPaths = degradedFastPaths;

  // ── Verify ───────────────────────────────────────────────────────────────
  let verifyFailures = 0;
  const zeroLoadedGuard = checkFamilyZeroLoadedGuard({
    family,
    entriesSeen,
    employersLoaded: okShops.length,
    fastPathSkips,
  });
  familyReport.zeroLoadedGuardFailed = !zeroLoadedGuard.ok;
  if (!zeroLoadedGuard.ok) {
    console.error(zeroLoadedGuard.message);
    verifyFailures++;
  }
  if (!DRY_RUN) {
    progress.phase(`${family}:verify`, okShops.length);
    for (const ok of okShops) {
      progress.add(1);
      const rows = await storage.baoEmployerRates.list({ employerId: ok.employerId, accountId });
      const byYmd = new Map(rows.map((r) => [r.effectiveYmd, r]));
      for (const e of ok.entries) {
        const row = byYmd.get(e.date);
        if (!row || Number(row.rate) !== Number(e.rate)) {
          console.error(`VERIFY (${family}): shop nid ${ok.nid} missing/mismatched rate row for ${e.date}`);
          verifyFailures++;
          verifyFailedNids.add(ok.nid);
        }
      }
      for (const r of rows) {
        if ((r.data as any)?.source === "s1-migration" && !ok.desiredDates.has(r.effectiveYmd)) {
          console.error(`VERIFY (${family}): shop nid ${ok.nid} stale migration-owned rate row remains for ${r.effectiveYmd}`);
          verifyFailures++;
          verifyFailedNids.add(ok.nid);
        }
      }
    }
  }

  if (!DRY_RUN) {
    await advanceFingerprints(
      idMapEntity,
      pendingAdvance.filter((p) => !verifyFailedNids.has(p.s1Id) && !rejects.hasAnyIn(p.s1Id, ADVANCE_BLOCKERS)),
      LOGIC_VERSION,
    );
  }

  const sweep = await sweepDeletions({
    entity: idMapEntity,
    loaders: [LOADER],
    sourceIds: sourceNids,
    dryRun: DRY_RUN,
    policy: async (c) => ({
      action: "delete",
      apply: async () => {
        const rows = await storage.baoEmployerRates.list({ employerId: c.s2Id, accountId });
        for (const r of rows) {
          if ((r.data as any)?.source !== "s1-migration") continue;
          await withNotificationsSuppressed(() => storage.baoEmployerRates.delete(r.id));
        }
      },
    }),
  });
  summary.deleted += sweep.deleted;
  familyReport.sweep = { candidates: sweep.candidates, deleted: sweep.deleted, alreadyHandled: sweep.alreadyHandled };
  if (!DRY_RUN) {
    const durableRows = await storage.baoEmployerRates.list({ accountId });
    familyReport.durabilitySnapshot = buildEmployerRateSnapshot(durableRows);
  }

  return { report: familyReport, verifyFailures, findings: sweep.findings };
}

async function main() {
  const startedAt = new Date();
  await throttleStorageOpLogs();
  await ensureStagingSchema();
  await ensureIdMap();

  const rejects = new RejectLog();
  const summary = emptySummary();
  const progress = makeProgressLogger(LOADER, 0);
  progress.phase("pre-scan");

  const targets = await resolveHourlyTargets();
  const shops = await loadStaged("grievance_shop");

  const erResult = await runFamilyLoad(targets.er, shops, rejects, summary, progress);
  const hwpResult = targets.hwp
    ? await runFamilyLoad(targets.hwp, shops, rejects, summary, progress)
    : null;

  const verifyFailures = erResult.verifyFailures + (hwpResult?.verifyFailures ?? 0);
  const findings = [...erResult.findings, ...(hwpResult?.findings ?? [])];

  // Preserve top-level ER fields for existing sync/durability consumers while
  // reporting per-family breakdowns for both ER and HWP.
  const report: Record<string, unknown> = {
    ...erResult.report,
    target: describeDatabaseTarget(resolveDatabaseUrl()),
    loaderLogicVersion: LOGIC_VERSION,
    shopsStaged: shops.length,
    families: {
      er: erResult.report,
      hwp: hwpResult ? hwpResult.report : { skipped: "no_enabled_hwp_hourly_config" },
    },
    rejectSamples: rejects.samples,
  };

  progress.stop();

  const result = buildLoaderResult({
    loader: LOADER,
    logicVersion: LOGIC_VERSION,
    dryRun: DRY_RUN,
    forceReconcile: FORCE_RECONCILE,
    summary,
    rejects,
    allowedRejects: ALLOWED_REJECTS,
    verifyFailures,
    findings,
    allowedFindings: ALLOWED_FINDINGS,
    detail: report,
  });
  emitLoaderResult(result);
  if (!DRY_RUN) await recordRun(startedAt, { loader: LOADER, forceReconcile: FORCE_RECONCILE }, result as unknown as Record<string, unknown>);

  if (result.rejectGate.status === "fail") {
    console.error(
      `FAIL: reject reason(s) not allowed for this run: ${result.rejectGate.disallowed.map((d) => `${d.reason}=${d.count}`).join(", ")}. ` +
        `Every expected reject class must be explicitly allowed via --allow-rejects.`,
    );
  }
  if (result.blockingFindings.length > 0) {
    console.error(`FAIL: ${result.blockingFindings.length} blocking sync finding(s) — resolve or acknowledge via --allow-findings.`);
  }
  process.exit(loaderExitCode(result));
}

if (isImportOnlyCheck()) process.exit(0);
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
