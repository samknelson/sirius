import { z } from "zod";
import { ledgerMinor, ledgerDecimal } from "../../../shared/ledger-payment";
export { EMPLOYER_SUBMITTED, paymentStatuses, paymentStatusLabel, ledgerMinor, ledgerDecimal } from "../../../shared/ledger-payment";
export function legalPaymentMinor(value: string, currency: string): bigint {
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Check and wire payments require a configured financial currency.");
  const precision = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  if (precision === 0 && ledgerMinor(value) % 100n !== 0n) throw new Error(`Amounts in ${currency} must be whole numbers.`);
  return ledgerMinor(value);
}

export const legalRemittanceSchema = z.object({
  amount: z.string().trim().max(30).default(""),
  method: z.enum(["check", "wire"]).optional(),
  paymentType: z.string().max(100).optional(),
  merchant: z.string().trim().max(200).optional(),
  checkTransactionNumber: z.string().trim().max(200).optional(),
  timing: z.enum(["planned", "already_sent"]).optional(),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional(),
  bankNickname: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(2000).optional(),
}).strict();
export type LegalRemittance = z.infer<typeof legalRemittanceSchema>;

export const legalPayerSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("contact"), contactId: z.string().min(1).max(100) }).strict(),
  z.object({
    source: z.literal("new"), name: z.string().trim().min(1).max(200),
    email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    saveContact: z.boolean(),
  }).strict(),
]);
export type LegalPayer = z.infer<typeof legalPayerSchema>;

export interface LegalPayerHandoff {
  attemptId: string;
  name: string;
  email: string;
  contactId: string | null;
  savedContact: boolean;
  status: "queued" | "sent" | "blocked" | "failed";
  message: string;
  requestedAt: string;
  commId?: string;
}

export interface LegalChargeGroup {
  eaId: string;
  accountId: string;
  accountName: string;
  currency: string;
  amount: string;
  entries: number;
  invoicePaths: string[];
}

export interface LegalPopulation {
  totalRows: number;
  distinctWorkers: number;
  unresolvedRows: number;
  unresolvedIdentityRows: number;
  unconfirmedWorkers: number;
  confirmedWorkers: number;
  workersWithBenefits: number;
  workersWithoutBenefits: number;
  benefitReadFailures: number;
  existingGrants: number;
  contactDifferences: { workers: number; email: number; phone: number; address: number; failedWorkers: number; unconfirmedWorkers: number };
  benefits: Array<{ benefitId: string; year: number; month: number; withBenefit: number; withoutBenefit: number; unresolvedWorkers: number }>;
}

export interface LegalConfirmationData {
  payerContacts?: Array<{ contactId: string; name: string; email: string | null; optedIn: boolean }>;
  canSavePayerContact?: boolean;
  completed: boolean;
  historical: boolean;
  population: LegalPopulation | null;
  totals: { newWorkers: number; newGrants: number; workersWithNewGrants: number; processedRows: number; failedRows: number; chargeFailures: number; chargeReadFailed: boolean; unpriceableGrants: number | null } | null;
  accounts: Array<LegalChargeGroup & {
    balance: string | null;
    error?: string;
    invoiceSummaryPath: string;
    methods: Array<{ id: string; name: string; method: "check" | "wire" }>;
    draft: LegalRemittance | null;
    payerHandoff?: LegalPayerHandoff | null;
    payment: { id: string; status: string; amount: string; paymentType: string; details: unknown } | null;
  }>;
}
