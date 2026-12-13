import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildMonthlyLaunchSchema,
  getPreviousCalendarMonth,
  MONTH_NAMES,
} from "../../server/plugins/wizards/plugins/monthly-launch-schema";
import { validateAgainstSchema } from "../../server/utils/json-schema-validator";
import { wizardPluginRegistry } from "../../server/plugins/wizards/registry";
import "../../server/generated/component-server-modules";

afterEach(() => {
  vi.useRealTimers();
});

describe("getPreviousCalendarMonth", () => {
  it("returns previous month within the same year", () => {
    expect(getPreviousCalendarMonth(new Date(2026, 11, 13))).toEqual({
      year: 2026,
      month: 11,
    });
    expect(getPreviousCalendarMonth(new Date(2026, 1, 1))).toEqual({
      year: 2026,
      month: 1,
    });
  });

  it("rolls January back to December of the previous year", () => {
    expect(getPreviousCalendarMonth(new Date(2027, 0, 15))).toEqual({
      year: 2026,
      month: 12,
    });
  });

  it("avoids end-of-month rollover bugs on the 31st", () => {
    expect(getPreviousCalendarMonth(new Date(2026, 2, 31))).toEqual({
      year: 2026,
      month: 2,
    });
  });
});

describe("monthly employer wizard launch schemas", () => {
  it("resolves dynamic previous-month defaults and readable oneOf month titles for all monthly employer plugins", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 10, 12, 0, 0));

    const baoPlugin = wizardPluginRegistry.get("bao_monthly_hours");
    expect(baoPlugin).toBeDefined();
    const bao = wizardPluginRegistry.resolveLaunchSchema(baoPlugin!)!.schema;
    expect(bao.properties?.year?.title).toBe("Work Year");
    expect(bao.properties?.year?.default).toBe(2026);
    expect(bao.properties?.month?.title).toBe("Work Month");
    expect(bao.properties?.month?.default).toBe(12);
    expect(bao.properties?.month?.description).toMatch(/hours were worked/i);
    expect(bao.properties?.month?.oneOf).toHaveLength(12);
    expect(bao.properties?.month?.oneOf?.[10]).toEqual({ const: 11, title: "November" });
    expect(bao.properties?.month?.oneOf?.[11]).toEqual({ const: 12, title: "December" });
    expect(bao.properties?.month?.enumNames).toBeUndefined();

    const baoCorrectionPlugin = wizardPluginRegistry.get("bao_monthly_hours_correction");
    expect(baoCorrectionPlugin).toBeDefined();
    const baoCorrection = wizardPluginRegistry.resolveLaunchSchema(baoCorrectionPlugin!)!.schema;
    expect(baoCorrection.properties?.year?.title).toBe("Work Year");
    expect(baoCorrection.properties?.year?.default).toBe(2026);
    expect(baoCorrection.properties?.month?.title).toBe("Work Month");
    expect(baoCorrection.properties?.month?.default).toBe(12);
    expect(baoCorrection.required).toEqual(["year", "month", "confirmCorrectionFile"]);

    for (const id of ["gbhet_legal_workers_monthly", "gbhet_legal_workers_corrections"]) {
      const plugin = wizardPluginRegistry.get(id);
      expect(plugin).toBeDefined();
      const schema = wizardPluginRegistry.resolveLaunchSchema(plugin!)!.schema;
      expect(schema.properties?.year?.title).toBe("Work Year");
      expect(schema.properties?.year?.default).toBe(2026);
      expect(schema.properties?.month?.title).toBe("Work Month");
      expect(schema.properties?.month?.default).toBe(12);
      expect(schema.properties?.month?.oneOf?.map((o) => o.title)).toEqual([...MONTH_NAMES]);
    }

    const local26Plugin = wizardPluginRegistry.get("gbhe_local26_hourly");
    expect(local26Plugin).toBeDefined();
    const local26 = wizardPluginRegistry.resolveLaunchSchema(local26Plugin!)!.schema;
    expect(local26.properties?.year?.title).toBe("Statement Year");
    expect(local26.properties?.year?.default).toBe(2026);
    expect(local26.properties?.month?.title).toBe("Statement Month");
    expect(local26.properties?.month?.default).toBe(12);
    expect(local26.properties?.format?.oneOf).toEqual([
      { const: "marriott_s2", title: "Marriott S2" },
      { const: "generic", title: "Generic (column-mapped)" },
    ]);
  });

  it("validates integer months 1..12 and rejects out-of-range values with AJV", () => {
    const schema = buildMonthlyLaunchSchema({ now: new Date(2026, 11, 13) });
    expect(validateAgainstSchema(schema, { year: 2026, month: 11 }).valid).toBe(true);
    expect(validateAgainstSchema(schema, { year: 2026, month: 12 }).valid).toBe(true);
    expect(validateAgainstSchema(schema, { year: 2026, month: 0 }).valid).toBe(false);
    expect(validateAgainstSchema(schema, { year: 2026, month: 13 }).valid).toBe(false);
    expect(validateAgainstSchema(schema, { year: 2026, month: "11" }).valid).toBe(false);
  });
});
