import { storage } from '../../../../../../../server/storage/database.js';

/**
 * The fund account a BAO monthly upload's withholding allocations sit on:
 * the enabled BAO hourly charge-plugin config's account where
 * `data.withholdingAccount === true` ("Holds contribution withholding").
 * A qualifying config scoped to the upload's employer wins over a global one;
 * zero or several qualifying candidates at the winning scope is an explicit
 * failure, never a first-match or name-based pick.
 *
 * Shared by the monthly-hours wizard (processing) and the S1 withheld-amounts
 * loader, so migrated allocations land on the same worker EAs processing
 * would use.
 */
export type BaoWithholdingAccountResolution =
  | { ok: true; accountId: string }
  | { ok: false; reason: 'none' | 'several' };

export const WITHHOLDING_ACCOUNT_NONE =
  'No enabled BAO Hourly charge plugin config with a ledger account has "Holds contribution withholding" enabled for this employer; enable "Holds contribution withholding" on one config before uploading withholding amounts';
export const WITHHOLDING_ACCOUNT_SEVERAL =
  'Multiple enabled BAO Hourly charge plugin configs with ledger accounts have "Holds contribution withholding" enabled for this employer; leave "Holds contribution withholding" enabled on only one config before uploading withholding amounts';

export async function resolveBaoWithholdingAccount(employerId: string): Promise<BaoWithholdingAccountResolution> {
  const configs = await storage.pluginConfigs.search('charge', {
    pluginId: 'bao-hourly',
    enabled: true,
  });
  type ChargeSub = { account?: string | null; scope?: string | null; employerId?: string | null } | null;
  type ChargeData = { withholdingAccount?: unknown } | null | undefined;
  const qualifying = configs.filter(
    (c) =>
      Boolean((c.subsidiary as ChargeSub)?.account) &&
      (c.config?.data as ChargeData)?.withholdingAccount === true,
  );
  const employerScoped = qualifying.filter((c) => (c.subsidiary as ChargeSub)?.employerId === employerId);
  const globalScoped = qualifying.filter((c) => !(c.subsidiary as ChargeSub)?.employerId);
  const candidates = employerScoped.length > 0 ? employerScoped : globalScoped;
  if (candidates.length === 0) return { ok: false, reason: 'none' };
  if (candidates.length > 1) return { ok: false, reason: 'several' };
  return { ok: true, accountId: (candidates[0].subsidiary as ChargeSub)!.account as string };
}
