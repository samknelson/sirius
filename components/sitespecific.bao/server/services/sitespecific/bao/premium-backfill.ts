import { WMB_SAVED_TRIGGER } from "../../../../../trust.benefits/server/charge-context";
import { logger } from "../../../../../../server/logger";
import {
  mergeEnabledChargeConfigs,
  toChargeConfig,
} from "../../../../../../server/plugins/ledger/charge/charge-config-resolution";
import { createLedgerEntries } from "../../../../../../server/plugins/ledger/charge/executor";
import {
  getChargePlugin,
  isChargePluginEnabled,
} from "../../../../../../server/plugins/ledger/charge/registry";
import type { LedgerTransaction } from "../../../../../../server/plugins/ledger/charge/types";
import { storage } from "../../../../../../server/storage/database";
import type { ChargePluginConfig } from "@shared/schema";
import type {
  BackfillBaoPremiumChargesRequest,
  BaoPremiumBackfillSummary,
} from "../../../../shared/premium-backfill";
import {
  SitespecificBaoPremiumPlugin,
  type BaoPremiumBackfillOutcome,
} from "../../../plugins/ledger/charge/plugins/sitespecific-bao-premium";

const PLUGIN_ID = "sitespecific-bao-premium";
const SERVICE = "bao-premium-backfill";

export class BaoPremiumBackfillError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "BaoPremiumBackfillError";
  }
}

interface BackfillSubject {
  subscriberWorkerId: string;
  benefitId: string;
  year: number;
  month: number;
  wmbId: string;
  employerId: string;
}

export interface BackfillProviderPremiumDeps {
  isPluginEnabled?: (pluginId: string) => Promise<boolean>;
  persistTransactions?: (
    transactions: LedgerTransaction[],
    throwOnFailure?: boolean,
  ) => Promise<number>;
}

function formatYm(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function sweptKey(
  eaId: string,
  workerId: string,
  benefitId: string,
  ym: string,
): string {
  return `${eaId}:${workerId}:${benefitId}:${ym}`;
}

/**
 * Backfill (or dry-run preview) BAO provider premium charges for all benefits
 * linked to a trust provider.
 *
 * - Evaluates each unique (subscriber, benefit, year, month) once per enabled
 *   `sitespecific-bao-premium` charge plugin configuration (never invoking any
 *   other charge plugin).
 * - Discovers both live WMB coverage groups (including orphan-dependent months)
 *   and existing `sitespecific-bao-premium` ledger entries so removed coverage
 *   can delete stale unpaid charges.
 * - Never modifies, moves, deletes, or re-charges any month that has already
 *   been swept into a generated premium file (`skippedSwept`).
 * - When `dryRun` is true, performs zero database writes.
 */
export async function backfillProviderPremiumCharges(
  input: BackfillBaoPremiumChargesRequest,
  deps?: BackfillProviderPremiumDeps,
): Promise<BaoPremiumBackfillSummary> {
  const { providerId, dryRun, startYm, endYm } = input;
  const checkEnabled = deps?.isPluginEnabled ?? isChargePluginEnabled;
  const persistTransactions = deps?.persistTransactions ?? createLedgerEntries;

  const plugin = getChargePlugin(PLUGIN_ID);
  if (!(plugin instanceof SitespecificBaoPremiumPlugin) || !(await checkEnabled(PLUGIN_ID))) {
    throw new BaoPremiumBackfillError(
      400,
      "BAO Provider Premium charge plugin is not enabled.",
    );
  }

  const provider = await storage.trustProviders.getTrustProvider(providerId);
  if (!provider) {
    throw new BaoPremiumBackfillError(404, "Trust provider not found");
  }

  const enabledConfigs = (
    await storage.pluginConfigs.search("charge", {
      pluginId: PLUGIN_ID,
      enabled: true,
    })
  )
    .map(toChargeConfig)
    .filter((config): config is ChargePluginConfig & { account: string } =>
      Boolean(config.account),
    );

  if (enabledConfigs.length === 0) {
    throw new BaoPremiumBackfillError(
      400,
      "No enabled BAO Provider Premium charge configuration with a ledger account was found.",
    );
  }

  const globalConfigs = enabledConfigs.filter((c) => c.scope === "global");
  const employerConfigsByEmployer = new Map<string, ChargePluginConfig[]>();
  for (const config of enabledConfigs) {
    if (config.scope === "employer" && config.employerId) {
      const list = employerConfigsByEmployer.get(config.employerId) ?? [];
      list.push(config);
      employerConfigsByEmployer.set(config.employerId, list);
    }
  }

  const allBenefits = await storage.trustBenefits.getAllTrustBenefits();
  const providerBenefits = allBenefits.filter((b) => b.providerId === providerId);
  const benefitIds = providerBenefits.map((b) => b.id);

  const summary: BaoPremiumBackfillSummary = {
    providerId,
    dryRun,
    startYm: startYm ?? null,
    endYm: endYm ?? null,
    benefitCount: benefitIds.length,
    evaluated: 0,
    created: 0,
    updated: 0,
    deleted: 0,
    unchanged: 0,
    skippedSwept: 0,
    errors: 0,
  };

  if (benefitIds.length === 0) {
    return summary;
  }

  const bounds = { startYm, endYm };
  const [coverageGroups, existingSubjects, sweptMonths] = await Promise.all([
    storage.baoLedger.listPremiumCoverageByBenefits(benefitIds, bounds),
    storage.baoPremiumFiles.listExistingPremiumEntrySubjects(benefitIds, bounds),
    storage.baoPremiumFiles.listSweptMonths(benefitIds, bounds),
  ]);

  const sweptSet = new Set(
    sweptMonths.map((row) => sweptKey(row.eaId, row.workerId, row.benefitId, row.ym)),
  );

  const subjectMap = new Map<string, BackfillSubject>();
  for (const group of coverageGroups) {
    const key = `${group.subscriberWorkerId}:${group.benefitId}:${group.year}:${group.month}`;
    subjectMap.set(key, {
      subscriberWorkerId: group.subscriberWorkerId,
      benefitId: group.benefitId,
      year: group.year,
      month: group.month,
      wmbId: group.ownWmbId ?? group.dependentWmbIds[0] ?? "backfill",
      employerId: group.employerId ?? "",
    });
  }
  for (const existing of existingSubjects) {
    const key = `${existing.subscriberWorkerId}:${existing.benefitId}:${existing.year}:${existing.month}`;
    if (!subjectMap.has(key)) {
      subjectMap.set(key, {
        subscriberWorkerId: existing.subscriberWorkerId,
        benefitId: existing.benefitId,
        year: existing.year,
        month: existing.month,
        wmbId: "backfill",
        employerId: existing.employerId ?? "",
      });
    }
  }

  const subjects = Array.from(subjectMap.values()).sort(
    (a, b) =>
      a.year - b.year ||
      a.month - b.month ||
      a.benefitId.localeCompare(b.benefitId) ||
      a.subscriberWorkerId.localeCompare(b.subscriberWorkerId),
  );

  // Cache provider entity-account IDs per ledger account to avoid repeated lookups.
  const providerEaIdByAccount = new Map<string, string | null>();
  async function getProviderEaId(accountId: string): Promise<string | null> {
    if (providerEaIdByAccount.has(accountId)) {
      return providerEaIdByAccount.get(accountId) ?? null;
    }
    const ea = await storage.ledger.ea.getByEntityAndAccount(
      "trust_provider",
      providerId,
      accountId,
    );
    const eaId = ea?.id ?? null;
    providerEaIdByAccount.set(accountId, eaId);
    return eaId;
  }

  for (const subject of subjects) {
    const applicableConfigs = mergeEnabledChargeConfigs(
      globalConfigs,
      subject.employerId
        ? (employerConfigsByEmployer.get(subject.employerId) ?? [])
        : [],
    ).filter((c): c is ChargePluginConfig & { account: string } => Boolean(c.account));

    const ym = formatYm(subject.year, subject.month);

    for (const config of applicableConfigs) {
      summary.evaluated++;
      try {
        const chargePluginKey = `${config.id}:${subject.subscriberWorkerId}:${subject.benefitId}:${subject.year}:${subject.month}`;
        const existingEntry = await storage.ledger.entries.getByChargePluginKey(
          PLUGIN_ID,
          chargePluginKey,
        );
        const providerEaId = await getProviderEaId(config.account);

        const isSweptOnExisting =
          existingEntry &&
          sweptSet.has(
            sweptKey(
              existingEntry.eaId,
              subject.subscriberWorkerId,
              subject.benefitId,
              ym,
            ),
          );
        const isSweptOnProviderEa =
          providerEaId &&
          sweptSet.has(
            sweptKey(
              providerEaId,
              subject.subscriberWorkerId,
              subject.benefitId,
              ym,
            ),
          );

        if (isSweptOnExisting || isSweptOnProviderEa) {
          summary.skippedSwept++;
          continue;
        }

        let outcome: BaoPremiumBackfillOutcome;
        if (dryRun) {
          outcome = await plugin.previewSubject(subject, config);
        } else {
          const result = await plugin.execute(
            {
              trigger: WMB_SAVED_TRIGGER,
              wmbId: subject.wmbId,
              workerId: subject.subscriberWorkerId,
              employerId: subject.employerId,
              benefitId: subject.benefitId,
              year: subject.year,
              month: subject.month,
            },
            config,
          );
          if (!result.success) {
            throw new Error(result.error || "BAO Provider Premium plugin failed");
          }
          if (result.transactions.length > 0) {
            await persistTransactions(result.transactions, true);
            if (!providerEaId) {
              providerEaIdByAccount.delete(config.account);
            }
          }
          const notifType = result.notifications?.[0]?.type;
          outcome =
            notifType === "created" ||
            notifType === "updated" ||
            notifType === "deleted"
              ? notifType
              : "unchanged";
        }

        summary[outcome]++;
      } catch (error) {
        summary.errors++;
        logger.error("Failed to backfill provider premium subject", {
          service: SERVICE,
          providerId,
          dryRun,
          subscriberWorkerId: subject.subscriberWorkerId,
          benefitId: subject.benefitId,
          year: subject.year,
          month: subject.month,
          configId: config.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  logger.info("Provider premium charges backfill completed", {
    service: SERVICE,
    ...summary,
  });

  return summary;
}
