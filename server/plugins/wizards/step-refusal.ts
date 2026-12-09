/**
 * A wizard step refusing a request it understood: the caller may not do
 * this (403) or the request does not fit the wizard's current state (400).
 * The dispatcher answers with this status and the message as written,
 * instead of treating the refusal as a server failure (500).
 */
export class WizardStepRefusal extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 = 400,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "WizardStepRefusal";
  }
}

/** The caller is not allowed to take this action. */
export function forbidden(message: string): WizardStepRefusal {
  return new WizardStepRefusal(message, 403);
}

/** The request cannot be applied to the wizard as it is now. */
export function refused(message: string, details?: Record<string, unknown>): WizardStepRefusal {
  return new WizardStepRefusal(message, 400, details);
}
