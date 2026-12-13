/**
 * Shared SSN validity classifier for the S1 contacts/workers importer, the
 * one-time S2 invalid-SSN cleanup script, and their tests.
 *
 * Fund ruling: `workers.ssn` holds only a valid 9-digit SSN. Any 9-digit
 * invalid or placeholder number (SSA-invalid area 000/666/9xx, group 00,
 * serial 0000, all-one-digit, or WORKER_MATCH_CONFIG.invalidSsnValues such as
 * 123456789) is routed to `worker_ids` under `system:alternate-tax-id` with
 * subtype `itin` for 9xx and `invalid_ssn` for all others. Non-9-digit values
 * keep the existing `ssn_not_9_digits` reject behavior.
 */
import { validateSSN } from "../../../../../shared/utils/ssn";
import { altTaxIdSubtype, type AltTaxIdSubtype } from "../../../../../shared/worker-identity";
import { WORKER_MATCH_CONFIG } from "../../../../worker.duplicates/server/services/worker-match/config";

export type ClassifiedS1Ssn =
  | { kind: "empty" }
  | { kind: "not_9_digits" }
  | { kind: "valid"; digits: string }
  | { kind: "invalid"; digits: string; subtype: AltTaxIdSubtype };

export function classifyS1Ssn(raw: string | null | undefined): ClassifiedS1Ssn {
  if (raw == null) return { kind: "empty" };
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { kind: "empty" };

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length !== 9) return { kind: "not_9_digits" };

  const isRepeatedDigit = /^(\d)\1{8}$/.test(digits);
  const isConfiguredInvalid = WORKER_MATCH_CONFIG.invalidSsnValues.includes(digits);
  const ssaValid = validateSSN(digits).valid;

  if (!ssaValid || isRepeatedDigit || isConfiguredInvalid) {
    return {
      kind: "invalid",
      digits,
      subtype: altTaxIdSubtype(digits),
    };
  }

  return { kind: "valid", digits };
}
