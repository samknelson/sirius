import type { FormParticipant } from "@/lib/form-contributions";

/** An optional allocation editor may replace the ordinary statement controls. */
export interface PaymentCreateAllocationProps {
  eaId?: string;
  entityType?: string;
  customAllocation: boolean;
  onCustomAllocationChange: (custom: boolean) => void;
  /** Synchronous preparation only: payment creation must not be retried after a post-save failure. */
  registerPreparation: (id: string, participant: Pick<FormParticipant, "validate" | "prepareData">) => () => void;
}

/** Read-only allocation origins may opt out of editing participant allocations. */
export interface PaymentAllocationViewProps {
  paymentDetails: unknown;
  onCustomAllocationChange: (custom: boolean) => void;
}
