import { describe, expect, it } from "vitest";
import { FormContributionError } from "@/lib/form-contributions";
import { prepareWithholdingAllocation, withholdingTotal, type WithholdingUpload } from "../../client/src/components/ledger/withholding-allocation";

const uploads: WithholdingUpload[] = [
  { wizardId: "first", year: 2026, month: 1, totalAmount: "10.25", allocationCount: 2, consumedByPaymentId: null },
  { wizardId: "second", year: 2026, month: 2, totalAmount: "4.75", allocationCount: 1, consumedByPaymentId: null },
];
describe("withholding allocation form preparation", () => {
  it("keeps ordinary payment fields and prepares an immutable source selection", () => {
    const ids = ["first", "second"];
    const result = prepareWithholdingAllocation({
      amount: "15.00", ledgerEaId: "employer-ea", status: "draft", details: { merchant: "Example" },
    }, ids, uploads);
    ids.push("later");
    expect(result).toEqual({
      amount: "15.00", ledgerEaId: "employer-ea", status: "draft",
      details: { merchant: "Example", baoUploadSource: { wizardIds: ["first", "second"] } },
    });
    expect(withholdingTotal(["first", "second"], uploads)).toBe("15.00");
  });
  it("retains the missing-selection refusal", () => {
    expect(() => prepareWithholdingAllocation({ amount: "15.00" }, [], uploads))
      .toThrow(expect.objectContaining({ title: "Upload selection required" }));
  });
  it("retains exact-total validation before a payment is submitted", () => {
    expect(() => prepareWithholdingAllocation({ amount: "14.99" }, ["first", "second"], uploads))
      .toThrow(FormContributionError);
    expect(() => prepareWithholdingAllocation({ amount: "14.99" }, ["first", "second"], uploads))
      .toThrow("Payment amount must exactly equal the selected uploads' total withholding of $15.00.");
  });
});
