import { storage } from '../../../../../../../server/storage/database.js';

/**
 * The fund account a BAO monthly upload's withholding allocations sit on:
 * the enabled BAO hourly charge-plugin config's account. A config scoped to
 * the upload's employer wins over a global one; zero or several candidates
 * at the winning scope is an explicit failure, never a first-match pick.
 *
 * Shared by the monthly-hours wizard (processing) and the S1 withheld-amounts
 * loader, so migrated allocations land on the same worker EAs processing
 * would use.
 */
export type BaoWithholdingAccountResolution =
  | { ok: true; accountId: string }
  | { ok: false; reason: 'none' | 'several' };

export const WITHHOLDING_ACCOUNT_NONE =
  'No enabled BAO Hourly charge plugin config with a ledger account applies to this employer; configure one before uploading withholding amounts';
export const WITHHOLDING_ACCOUNT_SEVERAL =
  'Multiple enabled BAO Hourly charge plugin configs with ledger accounts apply to this employer; disambiguate the configs before uploading withholding amounts';

export async function resolveBaoWithholdingAccount(employerId: string): Promise<BaoWithholdingAccountResolution> {
  const configs = await storage.pluginConfigs.search('charge', {
    pluginId: 'bao-hourly',
    enabled: true,
  });
  type ChargeSub = { account?: string | null; scope?: string | null; employerId?: string | null } | null;
  const withAccount = configs.filter((c) => (c.subsidiary as ChargeSub)?.account);
  const employerScoped = withAccount.filter((c) => (c.subsidiary as ChargeSub)?.employerId === employerId);
  const globalScoped = withAccount.filter((c) => !(c.subsidiary as ChargeSub)?.employerId);
  const candidates = employerScoped.length > 0 ? employerScoped : globalScoped;
  if (candidates.length === 0) return { ok: false, reason: 'none' };
  if (candidates.length > 1) return { ok: false, reason: 'several' };
  return { ok: true, accountId: (candidates[0].subsidiary as ChargeSub)!.account as string };
}
