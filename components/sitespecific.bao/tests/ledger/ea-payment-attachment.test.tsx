// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  mocks, queryClient, upload, json, until, get, click, select, render, submit,
} from "../../../../tests/ledger/fixtures/ea-payment-form";

beforeEach(() => {
  mocks.components.add("sitespecific.bao");
  queryClient.setQueryData(["/api/sitespecific/bao/withholding-uploads", { eaId: "employer-ea" }], [
    { wizardId: "upload-1", month: 1, year: 2026, totalAmount: "100.00", allocationCount: 2 },
  ]);
});

describe("upload-source payment attachments", () => {
  it("retains selection on validation and server save failures without uploading", async () => {
    await render();
    await select();
    await until(() => expect(get("radio-alloc-upload-source")).toBeTruthy());
    await click("radio-alloc-upload-source");
    await submit();
    expect(mocks.apiRequest).not.toHaveBeenCalled();
    await click("checkbox-upload-upload-1");
    mocks.apiRequest.mockRejectedValueOnce(new Error("Save refused"));
    await submit();
    await until(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Error" })));
    expect(upload).not.toHaveBeenCalled();
    expect(get("text-payment-attachment-name").textContent).toBe("check.png");
    await submit();
    await until(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(mocks.apiRequest).toHaveBeenCalledTimes(2);
  });
  it.each(["retry", "continue"])("recovers with %s without repeating financial creation or notifications", async action => {
    await render("adjustment");
    await until(() => expect(get("radio-alloc-upload-source")).toBeTruthy());
    await click("radio-alloc-upload-source");
    await click("checkbox-upload-upload-1");
    await select();
    upload.mockResolvedValueOnce(json({ message: "Payments filesystem is not configured" }, 503));
    await submit();
    await until(() => expect(get("text-payment-attachment-retry")?.textContent).toContain("Payments filesystem is not configured"));
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect((get("input-amount") as HTMLInputElement).closest("fieldset")!.disabled).toBe(true);
    expect((get("button-select-payment-attachment") as HTMLButtonElement).disabled).toBe(true);
    expect(get("button-submit")).toBeNull();
    expect(mocks.apiRequest.mock.calls[0][2]).toMatchObject({
      status: "cleared", details: { baoUploadSource: { wizardIds: ["upload-1"] } },
    });
    expect(mocks.apiRequest.mock.calls[0][2].details).not.toHaveProperty("proposedAllocation");
    await submit();
    await click(action === "retry" ? "button-retry-attachment" : "button-continue-saved-payment");
    await until(() => expect(mocks.navigate).toHaveBeenCalledWith("/ledger/payment/saved-payment"));
    expect(mocks.apiRequest).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledTimes(action === "retry" ? 2 : 1);
    expect(mocks.toast.mock.calls.filter(([t]) => t.title === "Ledger Entry Created")).toHaveLength(1);
  });
});
