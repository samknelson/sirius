import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

beforeEach(() => vi.resetModules());

async function setup(options: { installed?: boolean; enabled?: boolean } = {}) {
  const { alterHooks } = await import("@shared/alter");
  const source = await import("../../shared/trust-exemption-source");
  if (options.installed !== false) {
    const schema = z.object({ kind: z.literal("import"), recordId: z.string().min(1) });
    alterHooks.registerSync(source.exemptionSourceReadHook, {
      id: "example.import-source", component: "example.imports",
      priority: 10, metadata: {}, description: "Project validated import provenance",
      alter(value, { rawSource }) {
        if (!rawSource || typeof rawSource !== "object" || (rawSource as { kind?: unknown }).kind !== "import") return value;
        return { source: schema.parse(rawSource), sourceLabel: "Import" };
      },
    });
  }
  alterHooks.close({
    isKnown: () => true,
    isEnabled: () => options.enabled !== false,
    isEnabledSync: () => options.enabled !== false,
  });
  return source;
}

describe("component-owned exemption provenance", () => {
  it("projects only validated public fields and keeps display metadata out of stored source identity", async () => {
    const source = await setup();
    const result = source.readTrustBenefitEligibilityExemptionSourceInfo({
      id: "exemption", data: { privateData: "private-canary", source: {
        kind: "import", recordId: "record", privateKey: "source-canary",
      } },
    });
    expect(result).toEqual({ source: { kind: "import", recordId: "record" }, sourceLabel: "Import" });
    expect(source.trustBenefitEligibilityExemptionDataFor(result.source!))
      .toEqual({ source: { kind: "import", recordId: "record" } });
    expect(JSON.stringify(result)).not.toContain("canary");
  });
  it.each([
    { installed: true, enabled: false },
    { installed: false, enabled: true },
  ])("keeps an unavailable owner's source non-manual and unlinked: %j", async (options) => {
    const source = await setup(options);
    const result = source.readTrustBenefitEligibilityExemptionSourceInfo({
      id: "exemption", data: { source: { kind: "import", recordId: "private-canary" } },
    });
    expect(result).toEqual({ source: { kind: "unrecognized" }, sourceLabel: "System-created" });
    expect(JSON.stringify(result)).not.toContain("private-canary");
  });
  it("does not disclose unknown source kinds or fields", async () => {
    const source = await setup();
    expect(source.readTrustBenefitEligibilityExemptionSourceInfo({
      id: "exemption", data: { source: { kind: "unknown-canary", secret: "private-canary" } },
    })).toEqual({ source: { kind: "unrecognized" }, sourceLabel: "System-created" });
  });
  it("reserves null provenance for a manual entry", async () => {
    const source = await setup();
    for (const data of [null, {}, { source: null }, { privateData: true }]) {
      expect(source.readTrustBenefitEligibilityExemptionSourceInfo({ id: "exemption", data }))
        .toEqual({ source: null, sourceLabel: null });
    }
  });
  it("refuses malformed known provenance and malformed stored data", async () => {
    const source = await setup();
    expect(() => source.readTrustBenefitEligibilityExemptionSource({
      id: "exemption", data: { source: { kind: "import", recordId: 1 } },
    })).toThrow();
    expect(() => source.readTrustBenefitEligibilityExemptionSource({
      id: "exemption", data: [],
    })).toThrow("non-object data");
  });
});
