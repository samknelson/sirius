import { z } from "zod";
import type { PluginConfigWithSubsidiary } from "../../storage/system/plugin-configs";

/**
 * Per-kind plugin-config adapter (Task #353 — additive foundation).
 *
 * The unified plugin config storage (`storage.pluginConfigs`) is generic: a
 * base `plugin_configs` row plus an optional per-kind subsidiary row. The
 * generic CRUD + search routes in `server/modules/system/plugins-config.ts` know
 * nothing kind-specific — they delegate every kind-specific concern to the
 * adapter registered for that kind:
 *
 *   - `configSchema`        validates the flat create/update payload.
 *   - `searchParamsSchema`  validates the search request body.
 *   - `toRows`              splits a validated config into the base row +
 *                           optional subsidiary row (without the shared id,
 *                           which the route fills in after the base insert).
 *   - `hydrate`             merges a stored envelope back into the flat shape
 *                           returned to clients.
 *
 * A new plugin kind becomes fully manageable by registering one adapter —
 * no new storage methods, routes, or frontend required.
 */
export interface PluginConfigRows {
  base: {
    pluginKind: string;
    pluginId: string;
    enabled?: boolean;
    name?: string | null;
    /**
     * Optional, unique, editable stable identifier. The generic CRUD routes
     * inject this onto the base row from the validated payload, so per-kind
     * adapters do not need to thread it through `toRows`.
     */
    siriusId?: string | null;
    ordering?: number;
    data?: unknown;
  };
  /** Subsidiary columns (without `id`). Omit for kinds with no subsidiary. */
  subsidiary?: Record<string, unknown>;
}

/**
 * Describes one relational (subsidiary) field a kind carries beyond the base
 * envelope. The generic admin UI reads these from the kind's config-meta
 * endpoint and renders a matching input per field, so it can create/edit
 * kinds with relational dimensions (charge scope/employer/account, trust
 * policy/benefit/appliesTo, dispatch jobType) without any kind-specific code.
 * Kinds with no subsidiary (e.g. "dashboard") declare an empty list.
 */
/** A single fixed dropdown choice: the stored value and its visible label. */
export interface PluginConfigEnvelopeFieldChoice {
  value: string;
  label: string;
  /**
   * When true, the generic admin UI renders this choice but refuses to let the
   * operator turn it on — the selected plugin cannot accept it and the server
   * would reject the save (e.g. an event-notifier medium outside the
   * notifier's `supportedMedia`). Only produced by
   * {@link PluginConfigAdapter.envelopeFieldsForPlugin}, which is the only
   * place a kind knows which plugin the form is for. A choice that is already
   * stored on the config stays togglable so an existing bad value can be
   * cleared.
   */
  disabled?: boolean;
  /** Short human explanation shown beside a {@link disabled} choice. */
  disabledReason?: string;
}

/**
 * Describes the source of dropdown options the generic admin UI uses to render
 * a relational envelope field as a dropdown (Select) instead of a free-text
 * input. Provide EITHER:
 *
 * - a remote source (`endpoint` + `valueKey` + `labelKey`): the UI fetches
 *   `endpoint` (expected to return an array of objects), uses `valueKey` for
 *   each option's stored value and `labelKey` for its label; or
 * - a fixed list (`choices`): a static array of value/label pairs, for fields
 *   backed by a small closed enum (e.g. charge scope = global / employer).
 */
export interface PluginConfigEnvelopeFieldOptions {
  /** GET endpoint returning an array of option objects (e.g. "/api/ledger/accounts"). */
  endpoint?: string;
  /** Property on each option object used as the stored value (e.g. "id"). */
  valueKey?: string;
  /** Property on each option object used as the visible label (e.g. "name"). */
  labelKey?: string;
  /** A fixed list of choices, used instead of a remote endpoint. */
  choices?: PluginConfigEnvelopeFieldChoice[];
}

export interface PluginConfigEnvelopeField {
  /** Column / payload key (e.g. "scope", "employerId", "jobType"). */
  name: string;
  /** Human label for the form control. */
  label: string;
  /** Safe guidance shown beside the form control. */
  description?: string;
  /** Safe placeholder-only example rendered as structured text. */
  example?: string;
  /** Input type the UI should render. */
  type: "string" | "number" | "boolean";
  defaultValue?: string | number | boolean;
  minimum?: number;
  maximum?: number;
  step?: number;
  /** Enable editing only while the named boolean envelope field is true. */
  enabledWhen?: string;
  /** Whether the field must be provided (non-empty). */
  required?: boolean;
  /**
   * When present, the UI renders this field as a dropdown populated from the
   * given remote data source rather than a plain text input.
   */
  options?: PluginConfigEnvelopeFieldOptions;
  /**
   * When true, the UI renders the choices as a checkbox group allowing multiple
   * selections. The editor keeps a comma-joined string in local form state.
   */
  multiple?: boolean;
  /**
   * Persist a multiple field as an array rather than the legacy comma-joined
   * string. Declare this explicitly because both representations are valid
   * plugin contracts and the generic editor must not guess from the field name.
   */
  multipleStorage?: "array";
  /**
   * When true, the generic admin page offers this field as a filter in its
   * filter bar (in addition to the universal Plugin filter). The kind's
   * `searchParamsSchema` and subsidiary `buildConditions` must already accept
   * this field name for the filter to take effect.
   */
  filterable?: boolean;
}

export type PluginConfigWriteContext = PluginConfigRows & { kind: string; selfId?: string; adapter: PluginConfigAdapter };
type ConfigKind = NonNullable<ReturnType<typeof import("./kinds").getPluginKind>>;
type ConfigGate = { ok: true } | { ok: false; status: number; message: string };
export interface PluginConfigOperationContext {
  req: import("express").Request;
  res: import("express").Response;
  kind: string;
  adapter: PluginConfigAdapter;
  registration: ConfigKind;
  pluginGate(registration: ConfigKind, id: string | null | undefined, req: import("express").Request): Promise<ConfigGate>;
  ensureValidPlugin(registration: ConfigKind, id: string, data: unknown, res: import("express").Response): Promise<boolean>;
  hydrate(adapter: PluginConfigAdapter | undefined, envelope: PluginConfigWithSubsidiary): Record<string, unknown>;
}
export type PluginConfigOperation = (context: PluginConfigOperationContext) => Promise<void>;
/** A kind-owned, safe HTTP refusal; unexpected errors remain server failures. */
export class PluginConfigOperationError extends Error {
  constructor(readonly status: number, readonly body: Record<string, unknown>) {
    super(typeof body.message === "string" ? body.message : "Plugin configuration operation refused");
  }
}

export interface PluginConfigAdapter<TConfig = any, TSearch = any> {
  /** PluginKind discriminator — matches the `:kind` URL segment. */
  pluginKind: string;
  /** Validates the flat create/update payload. */
  configSchema: z.ZodType<TConfig>;
  /** Validates the search request body (filters; all optional). */
  searchParamsSchema: z.ZodType<TSearch>;
  /** Split a validated config into base + optional subsidiary rows. */
  toRows(input: TConfig): PluginConfigRows;
  /** Both callbacks run inside the generic save's transaction and request context. */
  beforeWrite?(context: PluginConfigWriteContext): Promise<void>;
  afterWrite?(context: PluginConfigWriteContext): Promise<Record<string, string>>;
  /** Optional kind-owned operations behind the existing authenticated bulk URLs. */
  operations?: { bulkCreate?: PluginConfigOperation; merge?: PluginConfigOperation; bulkSettings?: PluginConfigOperation };
  /**
   * Merge a stored envelope back into the flat API shape. Optional — falls
   * back to {@link defaultHydrate} (base columns + flattened subsidiary).
   */
  hydrate?(envelope: PluginConfigWithSubsidiary): Record<string, unknown>;
  /**
   * Relational (subsidiary) fields this kind carries beyond the base
   * envelope. Drives the generic admin UI's per-kind inputs. Omit / empty
   * for kinds with no subsidiary.
   */
  envelopeFields?: PluginConfigEnvelopeField[];
  /**
   * Narrow {@link envelopeFields} for one specific plugin of this kind.
   * `envelopeFields` is kind-level metadata (one list for the whole kind), but
   * an individual plugin may only accept a subset of a field's fixed choices —
   * an event notifier, for instance, declares its own `supportedMedia` and the
   * save route rejects anything outside it. Returning a per-plugin list lets
   * the shared admin dialog mark those choices unavailable up front instead of
   * offering a selection that is certain to 400.
   *
   * Return `null` (or omit the hook) when the kind's fields need no narrowing.
   * The route serves these alongside the kind-level list; the dialog prefers
   * the per-plugin entry and the filter bar keeps using the kind-level one.
   * This is presentation only — the server still validates authoritatively.
   */
  envelopeFieldsForPlugin?(plugin: unknown): PluginConfigEnvelopeField[] | null;
  /**
   * Optional uniqueness key. When present, the generic create/update routes
   * reject a config whose key collides with an existing row (excluding the row
   * being updated). The returned object is a {@link search} filter that selects
   * exactly the conflicting rows (e.g. charge's `{ pluginId, scope, employerId,
   * account }` 4-tuple). Return `null` to skip the check for a given input.
   */
  uniqueKey?(input: TConfig): Record<string, unknown> | null;
  /**
   * Produce the default flat config to seed for a singleton plugin that has no
   * config row yet. Called by the boot-time singleton seeder
   * ({@link bootstrapSingletonPluginConfigs}) once per singleton plugin of this
   * kind, then split via {@link toRows} and inserted. Return `null` to skip
   * seeding a particular plugin. Only meaningful for kinds whose plugins can be
   * singletons (e.g. cron); other kinds omit it.
   */
  seedDefault?(plugin: unknown): TConfig | null;
}

/** Reusable schema shape for the base columns every flat config carries. */
export const baseConfigSchemaShape = {
  pluginId: z.string().min(1),
  name: z.string().nullable().optional(),
  enabled: z.boolean().optional().default(false),
  // Treat a blank/whitespace-only sirius_id as null so it is never used as a
  // DOM element id and multiple unset rows don't collide on the unique index.
  siriusId: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().min(1).nullable().optional(),
  ),
  ordering: z.number().int().optional().default(0),
  data: z.unknown().optional().default({}),
};

/** Reusable schema shape for the base search filters every kind accepts. */
export const baseSearchSchemaShape = {
  pluginId: z.string().optional(),
  enabled: z.boolean().optional(),
  siriusId: z.string().optional(),
};

/**
 * Default hydration: flatten the envelope into `{ ...base, ...subsidiary }`
 * with the subsidiary's duplicate `id` stripped (the base `id` wins).
 */
export function defaultHydrate(envelope: PluginConfigWithSubsidiary): Record<string, unknown> {
  const { config, subsidiary } = envelope;
  const sub = subsidiary ? { ...subsidiary } : {};
  delete (sub as Record<string, unknown>).id;
  return { ...config, ...sub };
}

const ADAPTERS = new Map<string, PluginConfigAdapter>();

export function registerPluginConfigAdapter(adapter: PluginConfigAdapter): void {
  if (ADAPTERS.has(adapter.pluginKind)) {
    throw new Error(`Plugin config adapter for '${adapter.pluginKind}' already registered`);
  }
  ADAPTERS.set(adapter.pluginKind, adapter);
}

export function getPluginConfigAdapter(pluginKind: string): PluginConfigAdapter | undefined {
  return ADAPTERS.get(pluginKind);
}

export function listPluginConfigAdapters(): string[] {
  return Array.from(ADAPTERS.keys());
}
