import type { Request } from "express";
import type { JsonSchema } from "@shared/json-schema-form";
import type { Wizard } from "@shared/schema";
import type { storage as storageType } from "../../storage";
import type { BasePluginMetadata } from "../_core";
import type { FeedField } from "./engine/feed";

/**
 * The kinds of step a wizard plugin can declare. The fixed dispatcher
 * route set knows how to drive each one; adding a wizard never adds a
 * route.
 *
 * - `form`   → server JSON schema, rendered by the shared SchemaForm.
 *              Submitted via POST .../dispatch/:stepId/submit.
 * - `upload` → multipart file, POST .../dispatch/:stepId/upload.
 * - `run`    → async background work, POST .../dispatch/:stepId/run,
 *              progress polled off the wizard load route.
 * - `review` → confirmation step, POST .../dispatch/:stepId/submit.
 * - `results`→ read-only output view (columns + rows + CSV export),
 *              read via GET .../dispatch/:stepId/data and .../export.
 * - `custom` → escape hatch: an auto-discovered React component.
 */
export type WizardStepKind =
  | "form"
  | "upload"
  | "run"
  | "review"
  | "results"
  | "custom";

export type WizardStepState =
  | "pending"
  | "in_progress"
  | "completed"
  | "failed";

/** Uploaded file handed to an `upload` step's handler. */
export interface WizardUploadFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/**
 * Context handed to a step handler. Handlers do NOT persist wizard state
 * themselves — they return a `WizardStepResult` and the dispatcher owns
 * the read-modify-write. All data access goes through `storage`.
 */
export interface WizardStepContext {
  wizardId: string;
  wizard: Wizard;
  /** Ownership token for an asynchronously running step. */
  runId?: string;
  /** Leased processing: execution fence, safe diagnostics, runner-owned save. */
  processRun?: import("./process-run").ManagedProcessRun;
  /** Parsed + schema-validated input for submit handlers. */
  input: Record<string, unknown>;
  /** Uploaded file for `upload` steps. */
  file?: WizardUploadFile;
  req: Request;
  storage: typeof storageType;
  /**
   * Report incremental progress for a `run` step (0-100). Persists to
   * `wizard.data.progress[stepId]`, which the manifest surfaces so the
   * client can poll the load route (no bespoke poll route).
   */
  reportProgress: (percentComplete: number | null, details?: { phase?: string; processed?: number; total?: number }) => Promise<void>;
}

export interface WizardStepResult {
  /** A successful run may open its next registered step without rerunning it. */
  nextStep?: string;
  /**
   * Shallow-merged into the TOP LEVEL of `wizard.data` by the dispatcher.
   * Bulk row output must NOT go here — write it to `wizard_report_data`
   * via `storage.wizards.saveReportData` instead.
   */
  data?: Record<string, unknown>;
  /** Optional new status for the wizard row. */
  status?: string;
}

/**
 * One step of a wizard plugin. The gating fields (`requiredComponent` /
 * `requiredPolicy`) are declared right here next to the handler, so a
 * reviewer can answer "who can invoke this step?" from the dispatcher
 * plus this declaration alone.
 */
export interface WizardStepHandler {
  /** Serialize this step's submit and result persistence against the wizard row. */
  serializeSubmit?: boolean;
  id: string;
  name: string;
  description?: string;
  kind: WizardStepKind;
  /** Omit inactive sections from navigation, retaining the current step. */
  isVisible?: (wizard: Wizard) => boolean;
  /** The shell awaits the active draft submission before navigating. */
  submitOnNext?: boolean;
  suppressIncompleteAlert?: boolean;
  /** Step-level component gate (on top of the plugin-level gate). */
  requiredComponent?: string;
  /** Step-level access-policy gate (on top of the plugin-level gate). */
  requiredPolicy?: string;
  /** JSON Schema for `form` steps, rendered client-side by SchemaForm. */
  schema?: JsonSchema;
  /**
   * Dynamic per-step schema computed from the live wizard row. When
   * present it wins over the static `schema` — the manifest surfaces the
   * resolved schema and the dispatcher validates submits against it. Use
   * this when a form's options depend on earlier steps (e.g. the map step
   * of a feed wizard whose fields are the just-uploaded file's columns).
   */
  getSchema?: (wizard: Wizard) => JsonSchema | undefined;
  /** Opt-in saved form seed; unrelated forms retain their existing behavior. */
  getFormData?: (wizard: Wizard) => Record<string, unknown>;
  /** Admission check, also surfaced before starting the run. */
  getRunBlocker?: (wizard: Wizard) => string | undefined;
  /** Cheap admission-time validation/actor capture, before background execution. */
  prepareRun?: (ctx: WizardStepContext) => Promise<Record<string, unknown>>;
  /** Top-level data reset atomically with admission, never in a preliminary write. */
  startData?: Record<string, unknown>;
  /** Optional RJSF uiSchema companion to `schema`. */
  uiSchema?: Record<string, unknown>;
  /**
   * Escape-hatch component name for `run` / `results` / `custom` steps.
   * The dispatcher fully-qualifies it as `<wizardType>:<ComponentName>`
   * for the client component registry to resolve.
   */
  component?: string;
  /** Handler for `form` / `review` / `upload` steps (synchronous work). */
  submit?: (
    ctx: WizardStepContext,
  ) => Promise<WizardStepResult> | WizardStepResult;
  /** Handler for `run` steps (async background work; reports progress). */
  run?: (
    ctx: WizardStepContext,
  ) => Promise<WizardStepResult | void> | WizardStepResult | void;
  /** Synchronous refusal BEFORE acknowledging a background run. */
  beforeRun?: (ctx: WizardStepContext) => Promise<void>;
  /** Optional terminal wizard status for a thrown run. */
  failureStatus?: string;
  /** Best-effort hook AFTER terminal status/progress/results have committed.
   * Exceptions are logged separately and never change the run's outcome. */
  afterRunPersisted?: (wizard: Wizard, outcome: "completed" | "failed") => Promise<void>;
  /**
   * Explicitly permits a new run after a previous run has reached a terminal
   * state. Omitted steps require manual recovery; heartbeat expiry alone
   * never authorizes another generic run.
   */
  retrySafe?: boolean;
  /**
   * Generic computed step output, read via GET .../dispatch/:stepId/data
   * and exported via .../export. When present the dispatcher calls it and
   * returns its payload verbatim; the payload should carry `columns` and
   * `records` for the shared table + CSV export. When omitted, only
   * `results`-kind steps expose data (from the persisted report rows).
   * This lets feed/custom steps surface computed data through the SAME
   * generic route instead of any wizard-specific endpoint.
   */
  getData?: (
    ctx: WizardStepContext,
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  /** Read-only custom download through the same plugin/step authorization gates. */
  exportFile?: (
    ctx: WizardStepContext,
    format: string,
  ) => Promise<{ content: string; filename: string; mimeType: string }>;
  /**
   * Server-computed completion state, derived from the wizard row. When
   * omitted, the dispatcher derives a default from progress + currentStep.
   */
  getState?: (wizard: Wizard) => WizardStepState | Promise<WizardStepState>;
}

/**
 * Context handed to a plugin's custom `create` hook. `input` is the
 * schema-parsed create payload (with the first step + progress already
 * seeded by the create route). All persistence goes through `storage`.
 */
export interface WizardCreateContext {
  input: Record<string, unknown> & {
    type: string;
    entityId?: string | null;
    data?: Record<string, unknown>;
  };
  req: Request;
  storage: typeof storageType;
}

/**
 * Result of a custom `create` hook. Return `{ wizard }` on success or
 * `{ error, status }` to reject (the create route maps these to the HTTP
 * response). This is where per-wizard creation side effects live (e.g. the
 * monthly wizard's duplicate check + `wizard_employer_monthly` row) so the
 * generic create route stays free of wizard-specific branches.
 */
export interface WizardCreateResult {
  wizard?: Wizard;
  error?: string;
  status?: number;
}

/**
 * Context handed to a plugin's optional `prepareUpdate` hook. `incoming` is
 * the parsed `data` patch from the request; `merged` is the generic route's
 * shallow merge (with `progress` deep-merged). The hook may validate the
 * patch and/or adjust `merged` (e.g. a feed wizard clearing downstream step
 * data when the upload or mapping changes), so wizard-type-specific update
 * logic stays out of the generic route.
 */
export interface WizardUpdateContext {
  existing: Wizard;
  incoming: Record<string, unknown>;
  merged: Record<string, unknown>;
}

/**
 * Result of a plugin's `prepareUpdate` hook. Return `{ data }` with the
 * final `wizard.data` to persist, or `{ error, status }` to reject (the
 * route maps these to the HTTP response).
 */
export interface WizardUpdateResult {
  data?: Record<string, unknown>;
  error?: string;
  status?: number;
}

export interface WizardPlugin extends BasePluginMetadata {
  /** Matches wizard.entityType semantics (e.g. "employer"). */
  entityType?: string;
  /**
   * Overrides the default "*.mine" entity-scoping policy for this wizard's
   * `entityType` (see `ENTITY_MINE_POLICY` in `entity-access.ts`). The
   * policy is checked with the wizard's entityId; admins always pass. Use
   * this for self-service wizards whose access rule is richer than a plain
   * "mine" check (e.g. staff OR own record in an allowed lifecycle state).
   */
  entityAccessPolicy?: string;
  category?: string;
  /** Report-style wizard: gets a default retention + a Retention tab. */
  isReport?: boolean;
  /** Monthly feed wizard: surfaced by the employer monthly uploads dashboard. */
  isMonthly?: boolean;
  /** Correction feed wizard: excluded from primary monthly-upload columns. */
  isCorrection?: boolean;
  /** Guided enrollment display metadata; access is declared independently below. */
  isEnrollment?: boolean;
  /** Use saved-record authority at every read/dispatch/list boundary. */
  strictRecordAccess?: boolean;
  /** Additional actor restriction, including administrators, on private drafts. */
  allowsRecord?: (wizard: Wizard, req: Request) => Promise<boolean>;
  /** Explicit compatibility policy for old records without a saved entity scope. */
  legacyUnscopedAccess?: { policy: string; message: string };
  /** Pure legacy scope proposal; the host checks legacyUnscopedAccess.policy first. */
  getLegacyCreateScope?: (data: Wizard["data"] | undefined) => string | undefined;
  /** Refuse generic record updates in favor of the producer's own steps. */
  recordUpdateRefusal?: string;
  /**
   * Pure, synchronous validation of a persisted record's plugin-owned identity.
   * Runs after component checks, before any role bypass or
   * read/write access. Return an error to refuse access; undefined continues
   * through the ordinary authorization checks. Must not perform writes.
   */
  getRecordIdentityError?: (wizard: Wizard) => string | undefined;
  /**
   * Feed field definitions for feed-backed wizards, surfaced by
   * `/api/wizard-types/:type/fields` and consumed by the benefits step UI.
   * Absent on non-feed wizards.
   */
  getFields?: () => FeedField[];
  /**
   * JSON Schema describing inputs collected up-front at creation (before
   * any step runs) — e.g. a monthly feed's reporting year + month. The
   * generic client launcher renders it with the shared SchemaForm and the
   * create route validates the submitted values against it. Collected
   * values are stored under `wizard.data.launchArguments`.
   */
  launchSchema?: JsonSchema;
  /** Optional RJSF uiSchema companion to `launchSchema`. */
  launchUiSchema?: Record<string, unknown>;
  /**
   * Dynamic launch schema computed at request time. When present it wins
   * over the static `launchSchema`.
   */
  getLaunchSchema?: () => JsonSchema | undefined;
  /**
   * Optional custom creation hook. When present, the create route calls it
   * INSTEAD of the default `storage.wizards.create`, after generic gating,
   * entity-access, and launch-argument validation. Use it for per-wizard
   * creation side effects (duplicate/prerequisite checks, subsidiary rows).
   */
  create?: (
    ctx: WizardCreateContext,
  ) => Promise<WizardCreateResult> | WizardCreateResult;
  /**
   * Optional update hook. When present, the generic `PATCH /api/wizards/:id`
   * route calls it after its generic merge so the wizard can validate the
   * data patch and own its own reset behavior (e.g. a feed wizard clearing
   * downstream step data). Keeps wizard-type-specific update logic out of
   * the generic route.
   */
  prepareUpdate?: (
    ctx: WizardUpdateContext,
  ) => Promise<WizardUpdateResult> | WizardUpdateResult;
  /** Restrict top-level PATCH fields for plugins with server-owned lifecycle. */
  allowedRecordUpdates?: string[];
  mutationPolicy?: import("../../storage/wizard-mutation-policy").WizardMutationPolicy;
  /** Leased, non-repeatable processing with a plugin-owned persisted protocol identifier. */
  managedProcess?: { stepId: string; protocol: string; serverOwnedStatus?: boolean; rerunCompletedAdminOnly?: boolean };
  /** Compare the loaded data snapshot when admitting writes and avoid public response caching. */
  optimisticDataWrites?: boolean;
  /** Scope the framework's own run-lifecycle writes, never arbitrary plugin writes. */
  scopedRunProgressWrites?: boolean;
  /** Feed execution progress into the existing bounded, ownership-aware writer. */
  bufferedRunProgress?: boolean;
  /** Explicit typed listings use the declared plugin policy instead of the admin-only default. */
  listByPluginPolicy?: boolean;
  getCurrentStep?: (wizard: Wizard) => string | undefined;
  isReadOnly?: (wizard: Wizard) => boolean;
  /** Permit guided returns to earlier visible steps, never forward jumps. */
  allowStepReturn?: boolean;
  steps: WizardStepHandler[];
}

/** A single step as surfaced in the computed manifest. */
export interface WizardStepManifestEntry {
  formData?: Record<string, unknown>;
  runBlocker?: string;
  id: string;
  name: string;
  description?: string;
  kind: WizardStepKind;
  submitOnNext?: boolean;
  suppressIncompleteAlert?: boolean;
  schema?: JsonSchema;
  uiSchema?: Record<string, unknown>;
  /** Fully-qualified "<wizardType>:<ComponentName>" for the escape hatch. */
  component?: string;
  state: WizardStepState;
  requiredComponent?: string;
  requiredPolicy?: string;
  /** True only when the handler explicitly permits a retry after a terminal attempt. */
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

/** Computed manifest attached to the wizard load route when registered. */
export interface WizardManifest {
  wizardType: string;
  displayName: string;
  description: string;
  isReport: boolean;
  isEnrollment?: boolean;
  allowStepReturn?: boolean;
  readOnly?: boolean;
  currentStep: string;
  steps: WizardStepManifestEntry[];
}
