/**
 * Spec tests 1–4 and 11–12 (S1 statement month & category through the daily
 * sync): the shared read rules, watched-field staging, the category account
 * preflight and per-category balance parity. All pure — no database.
 */
import { describe, expect, it } from "vitest";
import { watchedFieldsDiffer, watchedFieldsFor } from "../../scripts/s1-migration/lib/incremental-node";
import {
  parseStatementMonth, statementYmdOfMonth, readPaymentStatementFields,
  readLedgerJsonCategory, resolveEntryCategory,
  serializeRawLedgerJson, assertValidStagedLedgerJson,
} from "../../scripts/s1-migration/lib/s1-payment-fields";
import {
  parseCategoryAccountSetting, validateCategoryRouting, type PluginAccountResolution, type CategoryAccountRow,
} from "../../scripts/s1-migration/lib/category-accounts";
import { CategoryParity, routeCategoryAr, routeCategoryPayment } from "../../scripts/s1-migration/lib/category-parity";

const MONTH = "field_sirius_statement_month";
const DEFER = "field_sirius_statement_defer";
const CATEGORY = "field_sirius_payment_category";
const CREATED = "field_sirius_datetime_created";

describe("watched-field staging (spec 1)", () => {
  const fields = watchedFieldsFor("sirius_payment");
  it("watches the three S1 statement fields on sirius_payment only", () => {
    expect([...fields].sort()).toEqual([CATEGORY, DEFER, MONTH].sort());
    expect(watchedFieldsFor("sirius_worker")).toEqual([]);
  });
  it("refreshes a changed watched value even though `changed` did not move", () => {
    const staged = { [MONTH]: [{ value: "2026-09-01 00:00:00" }], other: [{ value: "x" }] };
    expect(watchedFieldsDiffer(fields, { ...staged, [MONTH]: [{ value: "2026-10-01 00:00:00" }] }, staged)).toBe(true);
  });
  it("skips a payload whose watched values are unchanged (unwatched differences ignored)", () => {
    const staged = { [CATEGORY]: [{ value: "cobra" }], other: [{ value: "x" }] };
    expect(watchedFieldsDiffer(fields, { [CATEGORY]: [{ value: "cobra" }], other: [{ value: "y" }] }, staged)).toBe(false);
  });
  it("refreshes when a field is removed in S1 or newly added", () => {
    expect(watchedFieldsDiffer(fields, {}, { [DEFER]: [{ value: "Yes" }] })).toBe(true);
    expect(watchedFieldsDiffer(fields, { [DEFER]: [{ value: "Yes" }] }, {})).toBe(true);
    expect(watchedFieldsDiffer(fields, { [CATEGORY]: [{ value: "cobra" }] }, {})).toBe(true);
    expect(watchedFieldsDiffer(fields, {}, { [CATEGORY]: [{ value: "cobra" }] })).toBe(true);
    expect(watchedFieldsDiffer(fields, { [CATEGORY]: [{ value: "domestic_partnership" }] }, { [CATEGORY]: [{ value: "cobra" }] })).toBe(true);
  });
});

describe("raw ledger_json verbatim staging and fail-closed defect guards", () => {
  it("serializes mysql2-parsed JSON objects, arrays, and primitives to valid JSON text", () => {
    const serialized = serializeRawLedgerJson({ category: "cobra", meta: { source: "s1", ok: true } });
    expect(serialized).toBe('{"category":"cobra","meta":{"source":"s1","ok":true}}');
    expect(readLedgerJsonCategory(serialized)).toEqual({ category: "cobra", unparsed: false });

    expect(serializeRawLedgerJson(["a", 1])).toBe('["a",1]');
    expect(serializeRawLedgerJson(true)).toBe("true");
    expect(serializeRawLedgerJson(42)).toBe("42");
  });

  it("preserves already-string JSON verbatim and decodes Buffer / Uint8Array as UTF-8", () => {
    const rawStr = '{  "category" : "domestic_partnership", "note": "kept" }';
    expect(serializeRawLedgerJson(rawStr)).toBe(rawStr);
    expect(readLedgerJsonCategory(rawStr)).toEqual({ category: "domestic_partnership", unparsed: false });

    const buf = Buffer.from('{"category":"ee_hours_purchase"}', "utf8");
    expect(serializeRawLedgerJson(buf)).toBe('{"category":"ee_hours_purchase"}');
    expect(readLedgerJsonCategory(serializeRawLedgerJson(buf))).toEqual({ category: "ee_hours_purchase", unparsed: false });

    const u8 = new TextEncoder().encode('{"category":"cobra"}');
    expect(serializeRawLedgerJson(u8)).toBe('{"category":"cobra"}');

    expect(serializeRawLedgerJson(null)).toBeNull();
    expect(serializeRawLedgerJson(undefined)).toBeNull();
  });

  it("fails closed on '[object Object]' and non-string ledger_json values", () => {
    expect(() => serializeRawLedgerJson("[object Object]")).toThrow(/Staging defect.*\[object Object\]/);
    expect(() => serializeRawLedgerJson("  [object Object]  ")).toThrow(/Staging defect.*\[object Object\]/);
    expect(() => serializeRawLedgerJson(Buffer.from("[object Object]", "utf8"))).toThrow(/Staging defect.*\[object Object\]/);

    expect(() => assertValidStagedLedgerJson("[object Object]")).toThrow(/Staging defect.*\[object Object\]/);
    expect(() => assertValidStagedLedgerJson({ category: "cobra" })).toThrow(/Staging defect.*non-string/);
    expect(() => readLedgerJsonCategory("[object Object]")).toThrow(/Staging defect.*\[object Object\]/);
    expect(() => readLedgerJsonCategory({ category: "cobra" } as unknown as string)).toThrow(/Staging defect.*non-string/);
  });

  it("preserves genuine malformed S1 JSON strings at staging so the loader counts ledger_json_unparsed", () => {
    expect(serializeRawLedgerJson("{not json")).toBe("{not json");
    expect(readLedgerJsonCategory("{not json")).toEqual({ category: null, unparsed: true });
  });
});

describe("statement month parsing (spec 2, 3)", () => {
  it("takes the month by substring with no time-zone shift", () => {
    expect(parseStatementMonth([{ value: "2026-10-01 00:00:00" }])).toEqual({ month: "2026-10", invalid: false });
    expect(statementYmdOfMonth("2026-10")).toBe("2026-10-01");
    // 2026-11-01T00:00:00Z is still October 31 in Los Angeles; the label wins.
    expect(parseStatementMonth([{ value: "2026-11-01T00:00:00Z" }]).month).toBe("2026-11");
  });
  it.each([["2026-13-01"], [""], ["garbage"]])("treats %j as invalid (fallback to the timestamp month, counted)", raw => {
    expect(parseStatementMonth([{ value: raw }])).toEqual({ month: null, invalid: true });
  });
  it("absent is neither a month nor invalid", () => {
    expect(parseStatementMonth(undefined)).toEqual({ month: null, invalid: false });
  });
  it("the month wins over the defer flag", () => {
    expect(readPaymentStatementFields({ [MONTH]: [{ value: "2026-10-01" }], [DEFER]: [{ value: "Yes" }] }))
      .toMatchObject({ month: "2026-10", deferred: false });
    expect(readPaymentStatementFields({ [DEFER]: [{ value: "Yes" }] })).toMatchObject({ month: null, deferred: true });
    expect(readPaymentStatementFields({ [MONTH]: [{ value: "bad" }], [DEFER]: [{ value: "Yes" }] }))
      .toMatchObject({ month: null, deferred: true, monthInvalid: true });
  });
});

describe("category read rule (spec 4)", () => {
  it("stamp wins, then the payment field, then uncategorized", () => {
    const stamp = readLedgerJsonCategory('{"category":"ee_hours_purchase"}');
    expect(resolveEntryCategory(stamp.category, "cobra")).toBe("ee_hours_purchase");
    expect(resolveEntryCategory(readLedgerJsonCategory(null).category, "cobra")).toBe("cobra");
    expect(resolveEntryCategory(readLedgerJsonCategory('{"other":1}').category, null)).toBeNull();
  });
  it("unparseable JSON is uncategorized and flagged for counting", () => {
    expect(readLedgerJsonCategory("{nope")).toEqual({ category: null, unparsed: true });
  });
});

const ACCOUNTS: CategoryAccountRow[] = [
  { id: "cobra", siriusId: "S-COBRA", isActive: true, currencyCode: "USD" },
  { id: "dp", siriusId: null, isActive: true, currencyCode: "USD" },
  { id: "echp", siriusId: null, isActive: true, currencyCode: "USD" },
  { id: "ee", siriusId: null, isActive: true, currencyCode: "USD" },
];
const PLUGINS: PluginAccountResolution = {
  cobra: { accountId: "cobra", ambiguous: false },
  domestic_partnership: { accountId: "dp", ambiguous: false },
  ee_hours_purchase: { accountId: "echp", ambiguous: false },
  ee_contribution: { accountId: "ee", ambiguous: false },
};
const SETTING = JSON.stringify({ cobra: "S-COBRA", domestic_partnership: "dp", ee_hours_purchase: "echp", ee_contribution: "ee" });
const validate = (over: { setting?: string | null; plugins?: Partial<PluginAccountResolution>; accounts?: CategoryAccountRow[] } = {}) =>
  validateCategoryRouting({
    setting: over.setting === null ? null : parseCategoryAccountSetting(over.setting ?? SETTING),
    accounts: over.accounts ?? ACCOUNTS,
    plugins: { ...PLUGINS, ...over.plugins },
    s1AccountMap: new Map([[301, "ee"], [302, "other"]]),
  });

describe("category account preflight (spec 11)", () => {
  it("derives all four category accounts from S2 charge plugins when S1_CATEGORY_ACCOUNTS is unset", () => {
    expect(parseCategoryAccountSetting(undefined)).toBeNull();
    expect(parseCategoryAccountSetting("   ")).toBeNull();
    expect(validate({ setting: null })).toEqual({
      s1AccountNid: 301, eeAccountId: "ee",
      targets: { cobra: "cobra", domestic_partnership: "dp", ee_hours_purchase: "echp", ee_contribution: "ee" },
    });
  });
  it("fails closed when deriving from plugins if any plugin is missing/ambiguous or its account is missing/inactive/non-USD", () => {
    expect(() => validate({ setting: null, plugins: { cobra: { accountId: null, ambiguous: false } } }))
      .toThrow(/cobra:.*cannot derive/);
    expect(() => validate({ setting: null, plugins: { ee_contribution: { accountId: null, ambiguous: false } } }))
      .toThrow(/ee_contribution:.*cannot derive/);
    expect(() => validate({ setting: null, plugins: { ee_hours_purchase: { accountId: null, ambiguous: true } } }))
      .toThrow(/ambiguous/);
    expect(() => validate({ setting: null, accounts: ACCOUNTS.map(a => a.id === "dp" ? { ...a, isActive: false } : a) }))
      .toThrow(/inactive/);
    expect(() => validate({ setting: null, accounts: ACCOUNTS.map(a => a.id === "echp" ? { ...a, currencyCode: "HRS" } : a) }))
      .toThrow(/not USD/);
    expect(() => validate({ setting: null, accounts: ACCOUNTS.filter(a => a.id !== "ee") }))
      .toThrow(/does not exist/);
  });
  it("accepts a consistent optional override (id or sirius_id) and derives the S1 account", () => {
    expect(validate()).toEqual({
      s1AccountNid: 301, eeAccountId: "ee",
      targets: { cobra: "cobra", domestic_partnership: "dp", ee_hours_purchase: "echp", ee_contribution: "ee" },
    });
  });
  it("stops when an explicit override is incomplete or malformed", () => {
    expect(() => parseCategoryAccountSetting("{not json")).toThrow(/not valid JSON/);
    expect(() => validate({ setting: JSON.stringify({ cobra: "cobra", domestic_partnership: "dp", ee_contribution: "ee" }) }))
      .toThrow(/no S2 account mapped for category ee_hours_purchase/);
  });
  it("stops when an explicit override disagrees with any plugin account", () => {
    expect(() => validate({ plugins: { domestic_partnership: { accountId: "elsewhere", ambiguous: false } } }))
      .toThrow(/domestic_partnership: mapped account dp disagrees/);
    expect(() => validate({ plugins: { ee_contribution: { accountId: "elsewhere", ambiguous: false } } }))
      .toThrow(/ee_contribution: mapped account ee disagrees/);
  });
  it("stops when the plugin resolution is ambiguous or missing", () => {
    expect(() => validate({ plugins: { ee_hours_purchase: { accountId: null, ambiguous: true } } })).toThrow(/ambiguous/);
    expect(() => validate({ plugins: { cobra: { accountId: null, ambiguous: false } } })).toThrow(/cannot confirm/);
  });
  it("stops on inactive, non-USD or missing accounts", () => {
    expect(() => validate({ accounts: ACCOUNTS.map(a => a.id === "dp" ? { ...a, isActive: false } : a) })).toThrow(/inactive/);
    expect(() => validate({ accounts: ACCOUNTS.map(a => a.id === "echp" ? { ...a, currencyCode: "HRS" } : a) })).toThrow(/not USD/);
    expect(() => validate({ accounts: ACCOUNTS.filter(a => a.id !== "ee") })).toThrow(/does not exist/);
  });
});

describe("per-category balance parity (spec 12)", () => {
  const routing = validate();
  // Fixture: all four categories plus uncategorized on S1 account 301.
  const payments = new Map([
    [1, { [CATEGORY]: [{ value: "cobra" }] }],
    [2, { [CATEGORY]: [{ value: "domestic_partnership" }] }],
    [3, { [CATEGORY]: [{ value: "ee_contribution" }] }],
    [4, {}],
  ]);
  const ar = [
    { json: null, ref: 1, cents: -1000 }, { json: '{"category":"cobra"}', ref: null, cents: 1000 },
    { json: null, ref: 2, cents: -2000 }, { json: '{"category":"ee_hours_purchase"}', ref: null, cents: 3000 },
    { json: null, ref: 3, cents: -400 }, { json: null, ref: 4, cents: -500 }, { json: null, ref: null, cents: 900 },
  ];
  const fill = (misplace = false) => {
    const parity = new CategoryParity(routing);
    for (const row of ar) {
      const pf = row.ref != null ? readPaymentStatementFields(payments.get(row.ref)!) : undefined;
      const route = routeCategoryAr(routing, { json: row.json, paymentFields: pf });
      parity.addS1("ar", route.bucket, row.cents);
      const landed = misplace && row.json?.includes("cobra") ? "ee" : route.accountId;
      parity.addS2("ar", route.bucket, route.accountId, landed, row.cents);
    }
    for (const fields of payments.values()) {
      const route = routeCategoryPayment(routing, fields);
      parity.addS1("pay", route.bucket, 1500);
      parity.addS2("pay", route.bucket, route.accountId, route.accountId, 1500);
    }
    return parity;
  };
  it("passes per category, and the four accounts together equal the S1 account total", () => {
    const result = fill().evaluate(0, 0);
    expect(result.failures).toEqual([]);
    expect(result.perCategory.map(c => c.category)).toEqual(["cobra", "domestic_partnership", "ee_contribution", "ee_hours_purchase"]);
    expect(result.categoryAccountTotal).toMatchObject({ ok: true, ar: { s1Sum: "10.00", s2Sum: "10.00" } });
  });
  it("fails the category whose rows sit on the wrong S2 account, while the total still balances", () => {
    const result = fill(true).evaluate(0, 0);
    expect(result.perCategory.find(c => c.category === "cobra")?.ok).toBe(false);
    expect(result.categoryAccountTotal.ok).toBe(true);
  });
  it("fails the total when category-account rows sit outside the four accounts", () => {
    expect(fill().evaluate(0, 700).categoryAccountTotal.ok).toBe(false);
  });
});

describe("DP payment and AR routing (no date cutoff)", () => {
  const routing = validate();

  it("routes pre-2026-11 DP payments and their AR allocations directly to the DP account", () => {
    const octStmtInNov = {
      [CATEGORY]: [{ value: "domestic_partnership" }],
      [MONTH]: [{ value: "2026-10-01 00:00:00" }],
      [CREATED]: [{ value: "2026-11-03 18:00:00" }],
    };
    expect(routeCategoryPayment(routing, octStmtInNov)).toEqual({ accountId: "dp", bucket: "domestic_partnership" });
    expect(routeCategoryAr(routing, {
      json: null,
      paymentFields: readPaymentStatementFields(octStmtInNov),
    })).toEqual({ accountId: "dp", bucket: "domestic_partnership" });

    const preCutoffNoMonth = {
      [CATEGORY]: [{ value: "domestic_partnership" }],
      [CREATED]: [{ value: "2026-09-15 18:00:00" }],
    };
    expect(routeCategoryPayment(routing, preCutoffNoMonth)).toEqual({ accountId: "dp", bucket: "domestic_partnership" });
    expect(routeCategoryAr(routing, {
      json: null,
      paymentFields: readPaymentStatementFields(preCutoffNoMonth),
    })).toEqual({ accountId: "dp", bucket: "domestic_partnership" });
  });

  it("routes 2026-11+ DP payments, AR allocations, and stamped DP charges to the DP account", () => {
    const novStmtInOct = {
      [CATEGORY]: [{ value: "domestic_partnership" }],
      [MONTH]: [{ value: "2026-11-01 00:00:00" }],
      [CREATED]: [{ value: "2026-10-28 18:00:00" }],
    };
    expect(routeCategoryPayment(routing, novStmtInOct)).toEqual({ accountId: "dp", bucket: "domestic_partnership" });
    expect(routeCategoryAr(routing, {
      json: null,
      paymentFields: readPaymentStatementFields(novStmtInOct),
    })).toEqual({ accountId: "dp", bucket: "domestic_partnership" });

    expect(routeCategoryAr(routing, {
      json: '{"category":"domestic_partnership"}',
      paymentFields: undefined,
    })).toEqual({ accountId: "dp", bucket: "domestic_partnership" });
  });
});
