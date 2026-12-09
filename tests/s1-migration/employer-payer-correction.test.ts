import { describe, expect, it } from "vitest";
import { isEmployerPayerCorrection } from "../../scripts/s1-migration/lib/employer-payer-correction";

const routing = {
  s1AccountNid: 301, eeAccountId: "ee",
  targets: { cobra: "cobra", domestic_partnership: "dp", ee_hours_purchase: "echp", ee_contribution: "ee" },
} as const;
const employer = (id: string) => ({ entityType: "employer", entityId: id });
const check = (oldEntity: { entityType: string; entityId: string }, newEntity: { entityType: string; entityId: string },
  accounts: { old?: string; new?: string; category?: string | null; s1AccountNid?: number } = {}) =>
  isEmployerPayerCorrection({
    routing: routing as never, s1AccountNid: accounts.s1AccountNid ?? 2457512, category: accounts.category ?? null,
    oldEntity, newEntity, oldAccountId: accounts.old ?? "acct", newAccountId: accounts.new ?? "acct",
  });

describe("isEmployerPayerCorrection", () => {
  it("accepts pending → employer, employer → other employer and employer → pending on the same account", () => {
    expect(check(employer("pending"), employer("real"))).toBe(true);
    expect(check(employer("real"), employer("other"))).toBe(true);
    expect(check(employer("real"), employer("pending"))).toBe(true);
  });

  it("refuses any worker or contact payer and an unchanged employer", () => {
    expect(check(employer("real"), { entityType: "worker", entityId: "w" })).toBe(false);
    expect(check({ entityType: "worker", entityId: "w" }, employer("real"))).toBe(false);
    expect(check({ entityType: "contact", entityId: "c" }, employer("real"))).toBe(false);
    expect(check(employer("real"), employer("real"))).toBe(false);
  });

  it("refuses an account change unless it is a qualifying category move", () => {
    expect(check(employer("a"), employer("b"), { old: "acct", new: "other" })).toBe(false);
    expect(check(employer("a"), employer("b"), { s1AccountNid: 301, category: "cobra", old: "ee", new: "cobra" })).toBe(true);
    expect(check(employer("a"), employer("b"), { s1AccountNid: 301, category: "cobra", old: "ee", new: "dp" })).toBe(false);
  });
});
