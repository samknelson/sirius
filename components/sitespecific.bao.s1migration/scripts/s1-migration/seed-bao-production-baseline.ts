import "./lib/script-bootstrap";
/**
 * Seed the semantic BAO production ledger baseline:
 * - one active USD Employee Contributions account
 * - one active USD Employer Contributions account
 * - one active USD Hospitality Workforce Partnership account
 * - enabled global BAO Hourly configs targeting Employer Contributions and HWP,
 *   each with its own per-config billed/non-billed employment status lists
 *
 * Missing configs are created. Existing configs are NEVER overwritten — staff
 * edits (status lists, enabled flag, reconcileFromYmd) survive re-runs and are
 * reported as drift. Ambiguous, inactive, or non-USD accounts fail loudly.
 *
 * Usage: npx tsx scripts/s1-migration/seed-bao-production-baseline.ts
 */
import { pool } from "../../../../server/storage/db";
import { storage } from "../../../../server/storage/database";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import { createUnifiedOptionsStorage } from "../../../../server/storage/unified-options";
import { withNotificationsSuppressed } from "../../../../server/middleware/request-context";
import { registerChargePluginKind } from "../../../../server/plugins/ledger/charge";
import {
  BAO_HOURLY_BASELINE_CONFIGS,
  BAO_HOURLY_CONFIG,
  CONTRIBUTION_ACCOUNT_SPECS,
  EMPLOYMENT_STATUS_SPECS,
  detectBaoHourlyBaselineDrift,
  shouldBackfillWithholdingAccount,
  type BaoHourlyBaselineConfigSpec,
} from "./lib/production-baseline";
import { acquireMigrationSeedLock } from "./lib/migration-lock";

interface EmploymentStatusRow {
  id: string;
  name: string;
  code: string;
}

function normalized(value: string): string {
  return value.trim().toLowerCase();
}

function resolveEmploymentStatusMap(rows: EmploymentStatusRow[]): Map<string, EmploymentStatusRow> {
  const resolved = new Map<string, EmploymentStatusRow>();
  for (const spec of EMPLOYMENT_STATUS_SPECS) {
    const byName = rows.filter((row) => normalized(row.name) === normalized(spec.name));
    if (byName.length !== 1) {
      throw new Error(`employment status "${spec.name}" resolved to ${byName.length} rows (expected exactly one)`);
    }
    const row = byName[0];
    if (row.name !== spec.name || row.code !== spec.code) {
      throw new Error(
        `employment status mismatch for "${spec.name}": found name="${row.name}" code="${row.code}", expected code="${spec.code}"`,
      );
    }
    const byCode = rows.filter((candidate) => normalized(candidate.code) === normalized(spec.code));
    if (byCode.length !== 1 || byCode[0].id !== row.id) {
      throw new Error(`employment status code "${spec.code}" is ambiguous or belongs to another status`);
    }
    resolved.set(spec.code, row);
  }
  return resolved;
}

function resolveStatusIdsForConfig(
  spec: BaoHourlyBaselineConfigSpec,
  statusByCode: Map<string, EmploymentStatusRow>,
): { billedIds: string[]; nonBilledIds: string[]; billedNames: string[]; nonBilledNames: string[] } {
  const resolveList = (codes: readonly string[]) => {
    const ids: string[] = [];
    const names: string[] = [];
    for (const code of codes) {
      const row = statusByCode.get(code);
      if (!row) throw new Error(`baseline config "${spec.name}" references unknown status code "${code}"`);
      ids.push(row.id);
      names.push(row.name);
    }
    return { ids, names };
  };
  const billed = resolveList(spec.billedStatusCodes);
  const nonBilled = resolveList(spec.nonBilledStatusCodes);
  return {
    billedIds: billed.ids,
    nonBilledIds: nonBilled.ids,
    billedNames: billed.names,
    nonBilledNames: nonBilled.names,
  };
}

async function main() {
  const lockClient = await acquireMigrationSeedLock(pool);
  try {
    registerChargePluginKind();

    const statuses = (await createUnifiedOptionsStorage().list("employment-status")) as EmploymentStatusRow[];
    const statusByCode = resolveEmploymentStatusMap(statuses);

    const existingAccounts = await storage.ledger.accounts.getAll();
    const accountsByName = new Map<string, typeof existingAccounts>();
    for (const account of existingAccounts) {
      const key = normalized(account.name);
      accountsByName.set(key, [...(accountsByName.get(key) ?? []), account]);
    }

    const aliasesByAccountName = new Map<string, readonly string[]>();
    for (const acctSpec of CONTRIBUTION_ACCOUNT_SPECS) {
      aliasesByAccountName.set(acctSpec.name, acctSpec.aliases);
    }
    for (const cfgSpec of BAO_HOURLY_BASELINE_CONFIGS) {
      const existingAliases = aliasesByAccountName.get(cfgSpec.accountName) ?? [];
      aliasesByAccountName.set(cfgSpec.accountName, [
        ...new Set([...existingAliases, ...cfgSpec.accountNameAliases]),
      ]);
    }

    const resolvedAccounts = new Map<string, { id: string; name: string }>();
    const missingAccountSpecs: Array<(typeof CONTRIBUTION_ACCOUNT_SPECS)[number]> = [];
    for (const spec of CONTRIBUTION_ACCOUNT_SPECS) {
      const candidateNames = [spec.name, ...(aliasesByAccountName.get(spec.name) ?? [])];
      const matches = candidateNames.flatMap((n) => accountsByName.get(normalized(n)) ?? []);
      const uniqueMatches = [...new Map(matches.map((a) => [a.id, a])).values()];
      if (uniqueMatches.length > 1) {
        throw new Error(`multiple ledger accounts resolve to "${spec.name}"`);
      }
      if (uniqueMatches.length === 0) {
        missingAccountSpecs.push(spec);
        continue;
      }
      const account = uniqueMatches[0];
      if (!account.isActive || account.currencyCode !== "USD") {
        throw new Error(
          `ledger account "${spec.name}" conflicts with baseline (name="${account.name}", active=${account.isActive}, currency=${account.currencyCode})`,
        );
      }
      resolvedAccounts.set(spec.name, account);
    }

    const existingConfigs = await storage.pluginConfigs.getByKindAndPlugin(
      BAO_HOURLY_CONFIG.pluginKind,
      BAO_HOURLY_CONFIG.pluginId,
    );
    const existingWithSub = await Promise.all(
      existingConfigs.map(async (cfg) => {
        const composed = await storage.pluginConfigs.getWithSubsidiary(cfg.id);
        const subsidiary = composed?.subsidiary as {
          scope?: string;
          employerId?: string | null;
          account?: string | null;
        } | null;
        return { cfg, subsidiary };
      }),
    );

    type ConfigPlan = {
      spec: BaoHourlyBaselineConfigSpec;
      billedIds: string[];
      nonBilledIds: string[];
      billedNames: string[];
      nonBilledNames: string[];
      existing: (typeof existingWithSub)[number] | null;
      backfillWithholdingAccount: boolean;
      drift: string[];
    };

    const configPlans: ConfigPlan[] = [];
    for (const spec of BAO_HOURLY_BASELINE_CONFIGS) {
      const resolved = resolveStatusIdsForConfig(spec, statusByCode);
      const targetAccount = resolvedAccounts.get(spec.accountName) ?? null;

      const matches = existingWithSub.filter(({ cfg, subsidiary }) => {
        if (cfg.siriusId && cfg.siriusId === spec.siriusId) return true;
        if (
          targetAccount &&
          subsidiary?.scope === spec.scope &&
          subsidiary.employerId == null &&
          subsidiary.account === targetAccount.id
        ) {
          return true;
        }
        return false;
      });
      if (matches.length > 1) {
        throw new Error(
          `multiple BAO Hourly charge configs match "${spec.name}" (${matches.length}); expected at most one`,
        );
      }

      const existing = matches[0] ?? null;
      let backfillWithholdingAccount = false;
      let drift: string[] = [];
      if (existing) {
        if (!targetAccount) {
          throw new Error(`BAO Hourly config "${spec.name}" exists but account "${spec.accountName}" is missing`);
        }
        if (
          existing.subsidiary?.scope !== spec.scope ||
          existing.subsidiary.employerId != null ||
          existing.subsidiary.account !== targetAccount.id
        ) {
          throw new Error(
            `existing BAO Hourly config "${spec.name}" is not global or does not target "${spec.accountName}"`,
          );
        }
        backfillWithholdingAccount = shouldBackfillWithholdingAccount(spec, existing.cfg.data);
        const effectiveData = backfillWithholdingAccount
          ? { ...(existing.cfg.data as Record<string, unknown>), withholdingAccount: true }
          : existing.cfg.data;
        drift = detectBaoHourlyBaselineDrift({
          enabled: existing.cfg.enabled,
          data: effectiveData,
          expectedBilledIds: resolved.billedIds,
          expectedNonBilledIds: resolved.nonBilledIds,
          expectedWithholdingAccount: spec.withholdingAccount,
        });
      }

      configPlans.push({
        spec,
        ...resolved,
        existing,
        backfillWithholdingAccount,
        drift,
      });
    }

    let createdAccounts = 0;
    const configStatuses: Record<
      string,
      {
        status: "created" | "adopted" | "adopted_with_drift";
        siriusId: string;
        accountName: string;
        drift: string[];
        billedEmploymentStatuses: string[];
        nonBilledEmploymentStatuses: string[];
        withholdingAccountBackfilled?: boolean;
      }
    > = {};

    await withNotificationsSuppressed(() =>
      runInTransaction(async () => {
        for (const spec of missingAccountSpecs) {
          const account = await storage.ledger.accounts.create({
            name: spec.name,
            description: spec.description,
            currencyCode: "USD",
            isActive: true,
          });
          resolvedAccounts.set(spec.name, account);
          createdAccounts++;
        }

        for (const plan of configPlans) {
          if (!plan.existing) {
            const account = resolvedAccounts.get(plan.spec.accountName);
            if (!account) {
              throw new Error(`account "${plan.spec.accountName}" was not resolved`);
            }
            const config = await storage.pluginConfigs.create({
              pluginKind: plan.spec.pluginKind,
              pluginId: plan.spec.pluginId,
              enabled: true,
              name: plan.spec.name,
              siriusId: plan.spec.siriusId,
              ordering: plan.spec.ordering,
              data: {
                billedEmploymentStatusIds: plan.billedIds,
                nonBilledEmploymentStatusIds: plan.nonBilledIds,
                withholdingAccount: plan.spec.withholdingAccount,
              },
            });
            await storage.pluginConfigs.upsertSubsidiary("charge", {
              id: config.id,
              scope: plan.spec.scope,
              employerId: null,
              account: account.id,
            });
            configStatuses[plan.spec.key] = {
              status: "created",
              siriusId: plan.spec.siriusId,
              accountName: account.name,
              drift: [],
              billedEmploymentStatuses: plan.billedNames,
              nonBilledEmploymentStatuses: plan.nonBilledNames,
            };
          } else {
            if (plan.backfillWithholdingAccount) {
              await storage.pluginConfigs.update(plan.existing.cfg.id, {
                data: {
                  ...(plan.existing.cfg.data as Record<string, unknown>),
                  withholdingAccount: true,
                },
              });
            }
            const account = resolvedAccounts.get(plan.spec.accountName)!;
            configStatuses[plan.spec.key] = {
              status: plan.drift.length > 0 ? "adopted_with_drift" : "adopted",
              siriusId: plan.spec.siriusId,
              accountName: account.name,
              drift: plan.drift,
              billedEmploymentStatuses: plan.billedNames,
              nonBilledEmploymentStatuses: plan.nonBilledNames,
              ...(plan.backfillWithholdingAccount ? { withholdingAccountBackfilled: true } : {}),
            };
          }
        }
      }),
    );

    const finalAccounts = await storage.ledger.accounts.getAll();
    for (const spec of CONTRIBUTION_ACCOUNT_SPECS) {
      const candidateNames = [spec.name, ...(aliasesByAccountName.get(spec.name) ?? [])];
      const matches = finalAccounts.filter((account) =>
        candidateNames.some((n) => normalized(account.name) === normalized(n)),
      );
      if (matches.length !== 1) {
        throw new Error(`post-seed verification found ${matches.length} "${spec.name}" accounts`);
      }
    }
    const finalConfigs = await storage.pluginConfigs.getByKindAndPlugin("charge", "bao-hourly");
    if (finalConfigs.length < BAO_HOURLY_BASELINE_CONFIGS.length) {
      throw new Error(
        `post-seed verification expected at least ${BAO_HOURLY_BASELINE_CONFIGS.length} BAO Hourly configs, found ${finalConfigs.length}`,
      );
    }

    const erPlan = configPlans.find((p) => p.spec.key === "er")!;
    console.log(JSON.stringify({
      loader: "seed-bao-production-baseline",
      accounts: {
        created: createdAccounts,
        adopted: CONTRIBUTION_ACCOUNT_SPECS.length - createdAccounts,
      },
      baoHourlyConfig: configStatuses.er.status,
      baoHourlyConfigs: configStatuses,
      billedEmploymentStatuses: erPlan.billedNames,
      explicitlyNonBilledEmploymentStatuses: erPlan.nonBilledNames,
      outsideBilledAllowlist: EMPLOYMENT_STATUS_SPECS
        .filter(
          (spec) =>
            !erPlan.spec.billedStatusCodes.includes(spec.code) &&
            !erPlan.spec.nonBilledStatusCodes.includes(spec.code),
        )
        .map((spec) => spec.name),
    }, null, 2));
  } finally {
    lockClient?.release();
  }
}

main()
  .then(async () => {
    const { drainStorageSideEffects } = await import("../../../../server/storage/drain-storage-side-effects");
    await drainStorageSideEffects();
    await pool.end();
    console.log("DONE");
  })
  .catch(async (error) => {
    console.error(error);
    const { drainStorageSideEffects } = await import("../../../../server/storage/drain-storage-side-effects");
    await drainStorageSideEffects().catch(() => undefined);
    await pool.end().catch(() => undefined);
    process.exit(1);
  });
