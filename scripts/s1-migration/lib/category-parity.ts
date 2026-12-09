/**
 * Per-category balance parity for the S1 category account (rulings R2/R4).
 *
 * S1 holds COBRA, DP, EE hours purchase and EE contribution activity on ONE
 * account; S2 holds each on its own account. Each S1 row/payment on that
 * account is attributed to its category's S2 account, and the S2 side counts
 * toward the category only when the loaded row sits on exactly that account.
 * Separately, every loaded row counts toward the conserved total, so the four
 * S2 accounts together must equal the S1 account total.
 *
 * Pure (no IO) so verify-balance-parity and tests share the arithmetic.
 */
import { centsToStr, emptyStream, addS1, addS2, streamReport, type StreamAgg } from "./parity";
import {
  readLedgerJsonCategory, accountCategoryForEntry, readPaymentStatementFields,
  routingCategoryForPayment, type S1PaymentStatementFields,
} from "./s1-payment-fields";
import { targetAccountForCategory, type CategoryRouting } from "./category-accounts";

export type ParityStream = "ar" | "pay";

interface Agg { ar: StreamAgg; pay: StreamAgg }

/** Route an A/R row on the S1 category account (payment category + DP cutoff win). */
export function routeCategoryAr(
  routing: CategoryRouting,
  row: { json: string | null; paymentFields: S1PaymentStatementFields | undefined; fallbackMonth?: string | null },
): { accountId: string; bucket: string } {
  const { category } = accountCategoryForEntry({
    stamp: readLedgerJsonCategory(row.json).category,
    referencesPayment: !!row.paymentFields,
    paymentCategory: row.paymentFields?.category ?? null,
    paymentEffectiveMonth: row.paymentFields?.effectiveMonth ?? row.fallbackMonth ?? null,
  });
  const route = targetAccountForCategory(routing, category);
  return { accountId: route.accountId, bucket: route.bucket };
}

/** Route a payment on the S1 category account by its own category + DP cutoff. */
export function routeCategoryPayment(
  routing: CategoryRouting,
  fields: Record<string, unknown>,
): { accountId: string; bucket: string } {
  const stmt = readPaymentStatementFields(fields);
  const { category } = routingCategoryForPayment(stmt.category, stmt.effectiveMonth);
  const route = targetAccountForCategory(routing, category);
  return { accountId: route.accountId, bucket: route.bucket };
}

export class CategoryParity {
  private readonly perCategory = new Map<string, Agg>();
  private readonly total: Agg = { ar: emptyStream(), pay: emptyStream() };

  constructor(private readonly routing: CategoryRouting) {}

  private cat(bucket: string): Agg {
    let a = this.perCategory.get(bucket);
    if (!a) {
      a = { ar: emptyStream(), pay: emptyStream() };
      this.perCategory.set(bucket, a);
    }
    return a;
  }

  /** S1 side of one cleared row/payment on the category account. */
  addS1(stream: ParityStream, bucket: string, cents: number): void {
    addS1(this.cat(bucket)[stream], cents);
    addS1(this.total[stream], cents);
  }

  /** S2 side of the same row: category credit only on the exact target account. */
  addS2(stream: ParityStream, bucket: string, expectedAccountId: string, actualAccountId: string, cents: number): void {
    if (actualAccountId === expectedAccountId) addS2(this.cat(bucket)[stream], cents);
    addS2(this.total[stream], cents);
  }

  /**
   * Evaluate per-category drift and the conserved total. `arOutsideCents` is
   * the S2 sum of category-account rows that sit outside the four targets.
   */
  evaluate(toleranceCents: number, arOutsideCents: number): {
    perCategory: Array<Record<string, unknown>>;
    categoryAccountTotal: Record<string, unknown>;
    failures: string[];
  } {
    const failures: string[] = [];
    const drift = (scope: string, agg: Agg) => {
      const ar = agg.ar.s2Cents - agg.ar.s1Cents;
      const pay = agg.pay.s2Cents - agg.pay.s1Cents;
      const ok = Math.abs(ar) <= toleranceCents && Math.abs(pay) <= toleranceCents;
      if (!ok) failures.push(`${scope}: drift beyond tolerance (${toleranceCents}c) — ar=${centsToStr(ar)} payments=${centsToStr(pay)}`);
      return ok;
    };
    const perCategory = [...this.perCategory.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([bucket, agg]) => ({
        category: bucket,
        accountId: this.routing.targets[bucket as keyof CategoryRouting["targets"]],
        ar: streamReport(agg.ar),
        payments: streamReport(agg.pay),
        ok: drift(`category ${bucket}`, agg),
      }));
    let totalOk = drift("S1 category account total vs four S2 category accounts", this.total);
    if (arOutsideCents !== 0) {
      totalOk = false;
      failures.push(`S1 category account rows outside the four category accounts: ${centsToStr(arOutsideCents)}`);
    }
    return {
      perCategory,
      categoryAccountTotal: {
        ar: streamReport(this.total.ar),
        payments: streamReport(this.total.pay),
        arOutsideTargets: centsToStr(arOutsideCents),
        ok: totalOk,
      },
      failures,
    };
  }
}
