
export const EMPLOYER_SUBMITTED = "employer_submitted" as const;
export const paymentStatuses = ["draft", EMPLOYER_SUBMITTED, "canceled", "cleared", "error"] as const;
// Filter lists also offer "pending" (an online payment awaiting gateway
// confirmation). It is system-set only, so it is not in the editable list above.
export const paymentFilterStatuses = ["draft", "pending", EMPLOYER_SUBMITTED, "canceled", "cleared", "error"] as const;
export function paymentStatusLabel(status: string) {
  return status === EMPLOYER_SUBMITTED ? "Employer submitted — awaiting review" : status.charAt(0).toUpperCase() + status.slice(1);
}

// Ledger amounts have two decimal places. Never use floating point for comparisons.
export function ledgerMinor(value: string): bigint {
  if (!/^-?\d{1,8}(\.\d{1,2})?$/.test(value)) throw new Error("Enter a valid amount with at most two decimal places.");
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) * (value.startsWith("-") ? -1n : 1n);
}
export function ledgerDecimal(value: bigint): string {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}
