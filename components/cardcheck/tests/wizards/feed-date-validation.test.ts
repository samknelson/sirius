import { describe, expect, it } from "vitest";
import { BtuCardcheckImportWizard } from "../../server/plugins/wizards/engine/types/btu_cardcheck_import";

describe("BTU Card Check feed dates", () => {
  it.each([
    "2/29/24", "2/29/2024 10:30 AM", "2024-02-29T10:30:00Z",
  ])("preserves established support for %s", async signatureDate => {
    const errors = await new BtuCardcheckImportWizard().validateRow(
      { bpsEmployeeId: "123", signatureDate }, 0, "create",
    );
    expect(errors.some(error => error.field === "signatureDate")).toBe(false);
  });

  it.each([
    "2/30/2024 10:30 AM", "February 30, 2024", "2/29/2024 24:00",
    "2024-02-29T24:00:00Z", "2024-02-29T23:60:00Z",
  ])("rejects impossible calendar date %s", async signatureDate => {
    const errors = await new BtuCardcheckImportWizard().validateRow(
      { bpsEmployeeId: "123", signatureDate }, 0, "create",
    );
    expect(errors.some(error =>
      error.field === "signatureDate" && error.message.includes("Invalid calendar date"),
    )).toBe(true);
  });
});
