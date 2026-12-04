import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { transformPersonalDisplays } from "../../../../scripts/build/personal-displays";
import { baoMaskModeHelp } from "../../server/help/system/bao-mask-mode";
import { sanitizeHtml } from "../../../../shared/utils/html";

describe("owned case identity display boundaries", () => {
  it("masks only worker-backed entity labels, not notes or organization labels", () => {
    for (const relative of [
      "../../client/src/components/sitespecific/bao/CaseListPanel.tsx",
      "../../client/src/pages/sitespecific/bao/case-detail.tsx",
    ]) {
      const file = new URL(relative, import.meta.url);
      const code = readFileSync(file, "utf8");
      expect(code).toContain("useWorkerEntityDisplay");
      const transformed = transformPersonalDisplays(code, file.pathname).code;
      expect(transformed).not.toMatch(/mask\(entityDisplay/);
      expect(transformed).not.toMatch(/mask\([^)]*\.(?:memo|body|subject)\b/);
    }
  });
  it("keeps explicit COBRA identity slots and the reactive personal page title", () => {
    const detail = readFileSync(new URL("../../client/src/pages/sitespecific/bao/cobra-case-view.tsx", import.meta.url), "utf8");
    expect(detail).toContain("personalName ? <PersonalText>{value}</PersonalText> : value");
    expect(detail.match(/\n\s+personalName\n/g)).toHaveLength(2);
    const layout = readFileSync(new URL("../../client/src/components/layouts/BaoCobraCaseLayout.tsx", import.meta.url), "utf8");
    expect(layout).toContain("personal(cobraCase.coveredPersonName)");
    expect(layout).toContain("usePageTitle(title)");
  });
  it("keeps case-specific masking guidance with its removable owner", () => {
    const html = sanitizeHtml(baoMaskModeHelp.details!, "rich-document");
    for (const text of ["Covered Person", "Subscriber", "BAO case", "Case narratives, notes and letters remain unchanged"]) {
      expect(html).toContain(text);
    }
  });
});
