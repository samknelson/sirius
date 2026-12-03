import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { findSystemHelpsForPath, getAllSystemHelps, getSystemHelp, systemHelpEntriesHook } from "../../../../server/help/system";
import { baoPaymentAllocationHelp } from "../../server/help/system/bao-payment-allocation";

let enabled = true;
beforeAll(() => {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "test.payment-allocation-help", component: "sitespecific.bao", priority: 10,
    metadata: {}, description: "Offer owned payment help through the shared listing",
    alter: entries => [...entries, baoPaymentAllocationHelp],
  });
  alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });
});
describe("owned payment allocation guidance", () => {
  it("lists sanitized guidance on the intended forms and removes it when disabled", () => {
    const entry = getAllSystemHelps().find(help => help.id === baoPaymentAllocationHelp.id);
    expect(entry).toMatchObject({ source: "system", summary: baoPaymentAllocationHelp.summary });
    for (const text of ["<strong>Upload source</strong>", "equal the displayed selected total", "cannot be changed", "<strong>Retry attachment</strong>"]) {
      expect(entry?.details).toContain(text);
    }
    for (const path of ["/ea/example/payments/new", "/ea/example/payments/new/adjustment", "/ledger/payment/example/edit"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === baoPaymentAllocationHelp.id)).toBe(true);
    }
    for (const path of ["/ea/example/payments", "/ea/example/summary", "/ledger/accounts/example/payments/new", "/ledger/payment/example"]) {
      expect(findSystemHelpsForPath(path).some(help => help.id === baoPaymentAllocationHelp.id)).toBe(false);
    }
    enabled = false;
    expect(getSystemHelp(baoPaymentAllocationHelp.id)).toBeUndefined();
    expect(getSystemHelp("system:staff-payment-entry")).toBeDefined();
  });
});
