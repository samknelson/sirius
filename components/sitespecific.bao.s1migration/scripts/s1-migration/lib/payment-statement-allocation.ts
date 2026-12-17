import { isDeepStrictEqual } from 'node:util';
import { centsToStr, toCents } from './parity';
import { statementYmdOfMonth } from './s1-payment-fields';

type Details = Record<string, unknown>;

/** Replace only keys authored by T19. Older S2 allocation formats are decisions too. */
export function reconcileStatementAllocation(previous: Details, month: string | null,
  amount: string, eaId: string, ambiguous: boolean) {
  const details = { ...previous };
  for (const key of ['s1CheckNumber', 's1MerchantName', 's1LedgerAllocated', 's1NegativeAmount',
    's1StatementMonth', 's1StatementDefer', 's1Category']) delete details[key];

  const prior = previous.proposedAllocation;
  const snapshot = previous.s1AllocationSnapshot;
  const owned = Array.isArray(snapshot) && snapshot.length === 1 && isDeepStrictEqual(snapshot, prior);
  const cents = toCents(amount)!; // validated absolute S1 amount
  const conflict = ambiguous || (month != null && cents <= 0);
  const desired = month && !conflict
    ? [{ eaId, amount: centsToStr(cents), statementYmd: statementYmdOfMonth(month) }]
    : undefined;

  if ((!owned && ('proposedAllocation' in previous || 's1AllocationSnapshot' in previous)) ||
      previous.baoUploadSource || previous.statementAllocations || previous.participantStatementAllocations ||
      previous.statementMonth != null || previous.statementYear != null) {
    // Never adopt an unmarked S2 value, even if it happens to match today.
    // Keep a tombstone when staff explicitly removed a generated allocation.
    if ('s1AllocationSnapshot' in previous) details.s1AllocationSnapshot = 's2';
    return { details, action: 'preserved' as const, conflict: conflict || !desired || !isDeepStrictEqual(desired, prior) };
  }
  if (!desired) {
    delete details.proposedAllocation;
    delete details.s1AllocationSnapshot;
    return { details, action: owned ? 'removed' as const : 'absent' as const, conflict };
  }
  details.proposedAllocation = desired;
  details.s1AllocationSnapshot = structuredClone(desired);
  return { details, action: !owned ? 'added' as const : isDeepStrictEqual(desired, prior) ? 'unchanged' as const : 'changed' as const, conflict };
}
