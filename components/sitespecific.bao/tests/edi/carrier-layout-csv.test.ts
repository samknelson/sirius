import { describe, expect, it } from "vitest";
import { parse } from "csv-parse/sync";
import { registeredEdiPlugins } from "../../../trust.providers.edi/tests/edi/fixtures/harness";
import { carrierLayoutCsv } from "../../../trust.providers.edi/server/plugins/trust/provider-edi/carrier-csv";
import type { TrustProviderEdiContext } from "../../../trust.providers.edi/server/plugins/trust/provider-edi/registry";
import { kaiserEncodeNumber } from "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-kaiser";

describe("Kaiser QA export", () => {
  it("preserves overpunch and spaces rather than converting to numbers", () => {
    const kaiser = registeredEdiPlugins().find(plugin => plugin.id === "sitespecific-bao-kaiser")!;
    const context = { input: { asOfDate: "2026-10-01" }, configData: {} } as unknown as TrustProviderEdiContext;
    const qa: string[][] = parse(carrierLayoutCsv(kaiser, [{ duesAmount: kaiserEncodeNumber(-12.34) }], context), {
      relax_column_count: true, skip_empty_lines: false,
    });
    const heading = qa.find(row => row[0] === "QA-only field names: detail")!;
    const record = qa.find(row => row[0] === "QA-only record kind: detail")!;
    expect(record[heading.indexOf("Current Dues Amount")]).toBe("000123M");
    expect(record[heading.indexOf("FILLER1")]).toBe(" ".repeat(36));
  });
});
