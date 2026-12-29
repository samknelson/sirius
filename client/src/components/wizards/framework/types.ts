export type WizardStepState =
  | "pending"
  | "in_progress"
  | "completed"
  | "failed";

export interface WizardStepManifest {
  formData?: Record<string, unknown>;
  runBlocker?: string;
  id: string;
  name: string;
  description?: string;
  kind: string;
  /** Explicit server opt-in to save the active draft through Next. */
  submitOnNext?: boolean;
  suppressIncompleteAlert?: boolean;
  schema?: any;
  uiSchema?: Record<string, unknown>;
  /** Fully-qualified "<wizardType>:<ComponentName>" for the escape hatch. */
  component?: string;
  state: WizardStepState;
  requiredComponent?: string;
  requiredPolicy?: string;
  retrySafe?: boolean;
  managedProcess?: boolean;
  progress?: {
    status?: string;
    percentComplete?: number;
    error?: string;
    heartbeatAt?: string;
    runId?: string;
    protocol?: string;
    phase?: string;
    processed?: number;
    total?: number;
    rowIssues?: number;
    partialPostingRisk?: boolean;
    attempts?: Array<{
      runId?: string;
      status?: string;
      error?: string;
      startedAt?: string;
      completedAt?: string;
    }>;
  };
}

export interface WizardManifest {
  wizardType: string;
  displayName: string;
  description: string;
  isReport: boolean;
  isEnrollment?: boolean;
  allowStepReturn?: boolean;
  readOnly?: boolean;
  currentStep: string;
  steps: WizardStepManifest[];
}

/**
 * Props handed to an escape-hatch wizard step component (auto-discovered
 * via the client component registry). The default path — a `form` step
 * rendered by SchemaForm — never touches this.
 */
/** Props for a component-contributed header rendered above every step of one wizard type. */
export interface WizardHeaderProps {
  wizardId: string;
  data?: any;
  manifest: WizardManifest;
}

export interface WizardStepComponentProps {
  wizardId: string;
  wizardType: string;
  step: WizardStepManifest;
  data?: any;
}
