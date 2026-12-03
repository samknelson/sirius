import { FormContributionError } from "@/lib/form-contributions";

export interface WithholdingUpload {
  wizardId: string;
  year: number;
  month: number;
  totalAmount: string;
  allocationCount: number;
  consumedByPaymentId: string | null;
}

export function withholdingTotal(ids: readonly string[], uploads: readonly WithholdingUpload[]): string {
  return uploads.filter(upload => ids.includes(upload.wizardId))
    .reduce((sum, upload) => sum + parseFloat(upload.totalAmount), 0).toFixed(2);
}

export function prepareWithholdingAllocation(
  data: Record<string, unknown>,
  ids: readonly string[],
  uploads: readonly WithholdingUpload[],
): Record<string, unknown> {
  if (!ids.length) {
    throw new FormContributionError("Upload selection required", "Select at least one upload as the payment's allocation source.");
  }
  const total = withholdingTotal(ids, uploads);
  const amount = parseFloat(String(data.amount)) || 0;
  if (!Number.isFinite(Number(total)) || Math.abs(amount - Number(total)) > 0.005) {
    throw new FormContributionError("Amount mismatch", `Payment amount must exactly equal the selected uploads' total withholding of $${total}.`);
  }
  const details = data.details && typeof data.details === "object" && !Array.isArray(data.details)
    ? data.details as Record<string, unknown> : {};
  return { ...data, details: { ...details, baoUploadSource: { wizardIds: [...ids] } } };
}
