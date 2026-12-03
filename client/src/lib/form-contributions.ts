import { useCallback, useRef } from "react";

export interface FormParticipant {
  validate?: () => string | null;
  prepareData?: (data: Record<string, unknown>) => Record<string, unknown>;
  afterSave?: (id: string) => Promise<void>;
}
export class FormContributionError extends Error {
  constructor(readonly title: string, message: string) {
    super(message);
    this.name = "FormContributionError";
  }
}
export type RegisterForm = (id: string, participant: FormParticipant) => () => void;

export interface FormContributionSnapshot {
  prepareData(data: unknown): Record<string, unknown>;
  afterSave(id: string): Promise<void>;
}

/** Form-local participants; capture a snapshot before an asynchronous save. */
export function useFormContributions() {
  const participants = useRef(new Map<string, FormParticipant>());
  const register: RegisterForm = useCallback((id, participant) => {
    if (participants.current.has(id)) throw new Error(`Duplicate form participant: ${id}`);
    participants.current.set(id, participant);
    return () => { participants.current.delete(id); };
  }, []);
  function snapshot(): FormContributionSnapshot {
    // Closing/unmounting the editor must not discard work already submitted.
    const submitted = [...participants.current.values()];
    return {
      prepareData(data) {
        let prepared = { ...(data && typeof data === "object" ? data as Record<string, unknown> : {}) };
        for (const participant of submitted) {
          const error = participant.validate?.();
          if (error) throw new Error(error);
          prepared = participant.prepareData?.(prepared) ?? prepared;
        }
        return prepared;
      },
      async afterSave(id) {
        for (const participant of submitted) await participant.afterSave?.(id);
      },
    };
  }
  return {
    register, snapshot,
    prepareData: (data: unknown) => snapshot().prepareData(data),
    afterSave: (id: string) => snapshot().afterSave(id),
  };
}
