import { componentContributions } from "@shared/generated/component-contributions";
/**
 * Webclient-vendor plugin kind.
 *
 * A plugin of this kind declares an outside system (e.g. Stripe) that the site
 * calls through the web client framework. Each configuration row names the
 * SECRET that holds the vendor's API credentials (the secret NAME, never the
 * value) — the value is resolved at use-time from the environment, mirroring
 * how client-injection impls resolve their server-only API keys.
 *
 * Beyond metadata, the plugin owns the VENDOR-ONLY behaviour: the operations it
 * declares are pure vendor API calls that receive a resolved context carrying
 * the per-config API key and the config row, and they MUST NOT touch storage or
 * the database. All persistence (e.g. customer mappings and payment-method rows
 * for a payment vendor) is done by the calling module via `storage.*`.
 *
 * The payload types below named `Gateway*` describe the payment-gateway
 * operations specifically — they are the shapes those operations exchange, not
 * framework vocabulary, so they keep their payment names.
 *
 * This kind carries no relational dimensions, so its config lives entirely in
 * the base `plugin_configs` table; the editable `secretName` rides in `data`.
 */
import type { PluginConfig } from "@shared/schema";
import type {
  BasePluginMetadata,
  PluginConfigEnvelopeField,
  PluginValidationResult,
} from "../_core";
// Type-only: the vendor vocabulary is the web client framework's, and the
// framework's is the maintenance guard's. Naming a service here that those two
// do not know is exactly the split this import prevents.
import type {
  WcAnswer,
  WcDuration,
  WcService,
} from "../../services/webclient/types";
import type { JsonSchema, UiSchema } from "@shared/json-schema-form";
import type { WcEndpointPolicy } from "../../services/webclient/endpoint-policy";
import type { WcVendorHttp } from "../../services/webclient/vendor-http";

/**
 * Resolved per-operation context handed to every provider method. Built by the
 * generic module's credential resolver from a vendor config.
 */
export interface WcVendorContext {
  /** Credential metadata and value resolved by the generic framework. */
  credential: {
    /** Configured environment-variable name; absent for credential-free vendors. */
    secretName?: string;
    /** Secret value; empty only when the declaration allows no/optional credentials. */
    value: string;
  };
  /** The vendor config row driving this operation (carries `data`). */
  config: PluginConfig;
  /** Plugin-bound, destination-checked HTTP capability supplied by webclient. */
  http: WcVendorHttp;
}

export interface CreateCustomerInput {
  /** Human-readable customer name (e.g. the entity's name). */
  name: string;
  /** Opaque provider metadata (e.g. entity id / sirius id). */
  metadata?: Record<string, string>;
}

export interface GatewayCustomerResult {
  /** Opaque provider customer reference (e.g. Stripe `cus_...`). */
  customerRef: string;
}

export interface GatewaySetupSession {
  /** Client secret the provider's client SDK needs to collect a method. */
  clientSecret: string;
  /**
   * Provider public config the client add-form needs (e.g. publishable key,
   * available payment types). Kept opaque so the page stays provider-agnostic.
   */
  publicConfig: Record<string, unknown>;
}

export interface GatewayMethodSummary {
  type: string;
  card?: {
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
  } | null;
  us_bank_account?: {
    bank_name: string | null;
    last4: string | null;
    account_holder_type: string | null;
    account_type: string | null;
  } | null;
  billing_details?: unknown;
}

export interface GatewayMethodDetails {
  /** Full provider payment-method object. */
  paymentMethod: unknown;
  /** Optional deep link into the provider dashboard. */
  providerUrl?: string;
}

/**
 * Normalized provider-customer detail used by the generic customer view. Kept
 * provider-agnostic so the page can render any gateway's customer without
 * provider-specific knowledge. Providers map their native customer shape here.
 */
export interface GatewayCustomerDetails {
  /** Opaque provider customer reference (e.g. Stripe `cus_...`). */
  id: string;
  name: string | null;
  email: string | null;
  /** Unix epoch seconds the customer was created, when known. */
  created: number | null;
  currency: string | null;
  /** Minor-unit balance (e.g. cents), when known. */
  balance: number | null;
  delinquent: boolean | null;
  /** Optional deep link into the provider dashboard. */
  providerUrl?: string;
}

/**
 * Normalized result of a provider connection test. Kept provider-agnostic so
 * the admin test page can render any gateway's health without provider-specific
 * knowledge. Providers map their native account/balance shapes into this.
 */
export type WcConnectionStatus =
  | "connected"
  | "misconfigured"
  | "unreachable"
  | "unsupported";

/**
 * The deliberately small, provider-neutral result of service.test-connection.
 *
 * `status` is the only field callers should use to classify a check.  The
 * optional legacy fields are accepted while a provider is being migrated and
 * are removed by the registry normalizer before the result crosses the WC
 * boundary; they are retained here so third-party declarations can migrate
 * without a flag day.
 */
export interface GatewayConnectionTest {
  status?: WcConnectionStatus;
  /** True when the provider credentials authenticated successfully (legacy). */
  connected?: boolean;
  /** Provider account summary (present when connected). */
  account?: {
    id: string;
    email?: string | null;
    country?: string | null;
    defaultCurrency?: string | null;
    type?: string | null;
    /** Named capability flags (e.g. "Charges Enabled"). */
    capabilities?: { label: string; enabled: boolean }[];
  };
  /** Labeled balance lines (e.g. Available / Pending per currency). */
  balances?: { label: string; amount: number; currency: string }[];
  /** True when the credential targets a non-production/test environment. */
  testMode?: boolean;
  /** Populated when the connection failed. */
  error?: { message: string; type?: string; code?: string };
}

export interface NormalizedWcConnectionTest {
  status: WcConnectionStatus;
  account?: GatewayConnectionTest["account"];
  balances?: GatewayConnectionTest["balances"];
  testMode?: boolean;
  error?: { message: string; type?: string; code?: string };
}

/**
 * Complete legacy-to-canonical operation catalog.  Keep this map explicit:
 * it is used by the boot migration and is also the compatibility boundary for
 * persisted assignments.  Plugin ids and credential names are intentionally
 * absent from this catalog.
 */
export const WC_VENDOR_OPERATION_CATALOG = {
  ...Object.assign({} as Record<string, string>, ...componentContributions.map(p => p.operationAliases ?? {})),
  "test-connection": "service.test-connection",
  "test-email-connection": "service.test-connection",
  ping: "service.test-connection",
  "create-customer": "payments.customer.create",
  "retrieve-customer": "payments.customer.retrieve",
  "get-customer-details": "payments.customer.details",
  "create-setup-session": "payments.setup-session.create",
  "attach-method": "payments.payment-method.attach",
  "get-method-summary": "payments.payment-method.summary",
  "get-method-details": "payments.payment-method.details",
  "detach-method": "payments.payment-method.detach",
  "send-email": "communications.email.send",
  "validate-email": "communications.email.validate",
  "get-email-configuration": "communications.email.configuration.read",
  "get-default-from": "communications.email.sender.default",
  "validate-phone": "communications.phone.validate",
  "phone-lookup": "communications.phone.validate",
  "send-sms": "communications.sms.send",
  "read-configuration": "communications.sms.configuration.read",
  "list-phone-numbers": "communications.phone.list",
  "send-letter": "communications.postal.send",
  "address-verification": "communications.postal.address.verify",
  "verify-address": "communications.postal.address.verify",
  "letter-status": "communications.postal.letter.status",
  "cancel-letter": "communications.postal.letter.cancel",
  "list-templates": "communications.postal.template.list",
  "get-default-return-address": "communications.postal.return-address.default",
  geocode: "geography.address.geocode",
  "lookup-legislators": "civic.legislator.lookup",
  "district-lookup": "civic.district.lookup",
  login: "sitespecific.btu.cardcheck.login",
  "fetch-cardcheck": "sitespecific.btu.cardcheck.fetch",
} as const;

/** Stable aliases used by migration/contract tests and admin tooling. */
export const LEGACY_TO_CANONICAL_WC_OPERATION = WC_VENDOR_OPERATION_CATALOG;

export type LegacyWcVendorOperationName = keyof typeof WC_VENDOR_OPERATION_CATALOG;
export type CanonicalWcVendorOperationName =
  (typeof WC_VENDOR_OPERATION_CATALOG)[LegacyWcVendorOperationName];

export function canonicalizeWcVendorOperationName(name: string): string {
  return WC_VENDOR_OPERATION_CATALOG[name as LegacyWcVendorOperationName] ?? name;
}

export const normalizeWcVendorOperationName = canonicalizeWcVendorOperationName;

/**
 * Canonical ids are lowercase dotted paths. Hyphens and underscores are
 * allowed inside a segment because both spellings exist in public vendor
 * contracts (for example service.test-connection and fetch_sheets).
 */
export function isCanonicalWcVendorOperationName(name: string): boolean {
  return (
    name === "service.test-connection" ||
    /^(?:[a-z][a-z0-9_-]*\.)+[a-z][a-z0-9_-]*$/.test(name)
  );
}

/**
 * A single selectable payment method type in a provider's catalog. `id` is the
 * value stored on the config (e.g. "card"); `name`/`description` are display
 * text for the editor.
 */
export interface PaymentTypeOption {
  id: string;
  name: string;
  description?: string;
  /**
   * Whether this payment type can be SAVED as a reusable payment method via the
   * add-a-payment-method (SetupIntent) flow. Charge-only types (PayPal, BNPL,
   * vouchers, single-use redirects) set this to `false` so that flow never
   * offers or sends them to the provider. Omitted/`undefined` is treated as
   * eligible, so providers that don't distinguish keep working unchanged.
   */
  setupEligible?: boolean;
}

/**
 * What a plugin of this kind can be asked to do, and the shape of each
 * operation's arguments and result.
 *
 * An interface rather than a closed union, so a vendor that does something
 * this file has never heard of declares its own entry by merging into it:
 *
 *   declare module "…/wc-vendors/types" {
 *     interface WcVendorOperations {
   *       "communications.sms.send": { args: { to: string; body: string }; result: { sid: string } };
 *     }
 *   }
 *
 * Nothing here is required of a plugin. The kind used to mandate nine payment
 * methods, which is the reason it could only ever hold payment providers: a
 * vendor with no customers and no payment methods had to stub eight of them to
 * register at all. A plugin now declares the operations it has and stays
 * silent about the rest, and a caller asking for one it does not declare is
 * told so.
 */
export interface WcVendorOperations {
  "payments.configuration.read": {
    args: void;
    result: { isTestMode: boolean; paymentTypes: string[]; fingerprint: string; webhookConfigured: boolean };
  };
  "payments.session.validate": {
    args: { input: import("./payment-types").CreatePaymentSessionInput; customerWillBeCreated?: boolean };
    result: void;
  };
  "payments.session.create": {
    args: import("./payment-types").CreatePaymentSessionInput;
    result: import("./payment-types").GatewayPaymentSession;
  };
  "payments.intent.create": {
    args: Parameters<NonNullable<import("./payment-types").PaymentVendorImplementation["createPaymentIntent"]>>[1];
    result: import("./payment-types").GatewayPaymentIntent;
  };
  "payments.intent.retrieve": {
    args: { providerRef: string };
    result: import("./payment-types").GatewayPaymentIntent;
  };
  "payments.payment.retrieve": {
    args: { providerRef: string };
    result: import("./payment-types").NormalizedPayment;
  };
  "payments.payment.cancel": {
    args: { providerRef: string; authorization?: { adminAssistedAttemptId: string } };
    result: import("./payment-types").NormalizedPayment;
  };
  "payments.webhook.verify": {
    args: { rawBody: Buffer; headers: Record<string, string> };
    result: import("./payment-types").NormalizedGatewayEvent;
  };
  "service.test-connection": { args: void; result: GatewayConnectionTest };
  "payments.customer.create": { args: CreateCustomerInput; result: GatewayCustomerResult };
  "payments.customer.retrieve": { args: { customerRef: string }; result: { exists: boolean } };
  "payments.customer.details": { args: { customerRef: string }; result: GatewayCustomerDetails };
  "payments.setup-session.create": { args: { customerRef: string }; result: GatewaySetupSession };
  "payments.payment-method.attach": {
    args: { customerRef: string; methodToken: string };
    result: void;
  };
  "payments.payment-method.summary": { args: { methodRef: string }; result: GatewayMethodSummary };
  "payments.payment-method.details": { args: { methodRef: string }; result: GatewayMethodDetails };
  "payments.payment-method.detach": { args: { methodRef: string }; result: void };
}

export type WcVendorOperationName = keyof WcVendorOperations;
export type WcVendorOperationArgs<N extends WcVendorOperationName> =
  WcVendorOperations[N]["args"];
export type WcVendorOperationResult<N extends WcVendorOperationName> =
  WcVendorOperations[N]["result"];

interface WcVendorOperationDeclarationBase {
  /**
   * What is being attempted, in plain words — the second half of "Stripe is
   * unavailable: the site is in maintenance mode (attempted: …)".
   */
  description: string;
  /**
   * Whether the vendor may be asked when the answer cannot be written down.
   *
   * Per operation, because the two halves of any vendor want opposite answers.
   * Anything that creates or destroys something at the vendor must not fire
   * when the record of it cannot be saved: a customer created and forgotten is
   * created again next time, and a method detached but not deleted leaves a
   * row pointing at nothing. A read, a status check or a connection test has
   * nothing to record, and refusing one on a read-only connection would take
   * away the diagnosis an operator is in the middle of.
   */
  needsWritableDatabase: boolean;
  /**
   * Whether invoking this operation can cause an external side effect. This
   * is intentionally independent of database writability: a read-only probe
   * may still be an outbound call, while a local operation may write only to
   * this application's database.
   */
  externalSideEffect?: boolean;
  /**
   * Opt-in metadata for the administrator's manual-run surface.  Keeping this
   * on the declaration (rather than inferring it from the argument type) makes
   * the safety decision explicit and lets a plugin deliberately keep an
   * operation private.  The schema is data only; the handler never leaves the
   * registry.
   */
  manualRun?: {
    argsSchema: JsonSchema;
    uiSchema?: UiSchema;
    effect: "read" | "write";
  };
}

/**
 * A cached operation's complete storage policy.
 *
 * The key receives only the operation arguments. The framework prefixes it
 * with the resolved config id, so two connections to the same vendor can never
 * share an answer and credentials never enter the key.
 */
export interface WcVendorCachedOperationPolicy<TArgs> {
  mode: "cached";
  freshFor: WcDuration;
  failureRememberedFor: WcDuration;
  requestKey(args: TArgs): string;
}

export interface WcVendorUncachedOperationPolicy {
  mode: "uncached";
}

/**
 * Shape captured by the declaration helper before operation ids are known.
 *
 * Existing declarations omit `cache` and remain uncached. An explicit
 * `mode: "uncached"` is accepted when a plugin wants to state the decision.
 * Cached handlers return the framework's answer envelope because only the
 * transport can say whether the far end answered and whether that answer is
 * safe to store.
 */
export type WcVendorOperationDeclaration<
  TArgs = unknown,
  TResult = unknown,
> = WcVendorOperationDeclarationBase & (
  | {
      cache?: undefined | WcVendorUncachedOperationPolicy;
      run(ctx: WcVendorContext, args: TArgs): Promise<TResult>;
    }
  | {
      cache: WcVendorCachedOperationPolicy<TArgs>;
      run(ctx: WcVendorContext, args: TArgs): Promise<WcAnswer<TResult>>;
    }
);

/** One typed operation after its id has joined the shared vocabulary. */
export type WcVendorOperation<N extends WcVendorOperationName = WcVendorOperationName> =
  WcVendorOperationDeclaration<
    WcVendorOperationArgs<N>,
    WcVendorOperationResult<N>
  >;

export type WcVendorOperationMap = {
  [N in WcVendorOperationName]?: WcVendorOperation<N>;
};

/**
 * An operation as everything outside the framework sees it: what it is and
 * what it needs, with no way to do it.
 *
 * The runnable half is deliberately absent. See {@link RegisteredWcVendorPlugin}.
 */
export interface WcVendorOperationInfo {
  description: string;
  needsWritableDatabase: boolean;
  externalSideEffect: boolean;
  cacheMode: "cached" | "uncached";
  manualRun?: {
    argsSchema: JsonSchema;
    uiSchema?: UiSchema;
    effect: "read" | "write";
  };
}

export type WcVendorOperationInfoMap = {
  [N in WcVendorOperationName]?: WcVendorOperationInfo;
};

/**
 * A handler as the framework holds it, after its operation id is no longer in
 * the type.
 *
 * Loosely typed on purpose: the framework dispatches by a name it is given at
 * runtime, so it cannot know which operation's argument and result types apply
 * — that is the caller's knowledge, and `wcRequest`'s overload keeps it. The
 * per-operation typing is enforced where the plugin declares the handler and
 * where the caller names the operation; this is only the wire between them.
 */
export type WcVendorHandler = (
  ctx: WcVendorContext,
  args: never,
) => Promise<unknown>;

/**
 * A plugin as the registry hands it out.
 *
 * Identical to {@link WcVendorPlugin} except that its operations describe
 * themselves and cannot be run. Everything that asks the registry for a plugin
 * — the admin vendor list, the config editor, the ledger's capability check —
 * wants to know what a vendor can do, and none of them should be able to do
 * it: an outbound call made straight off this object would skip the
 * maintenance refusal, the writable-database gate and the usage count. The
 * handlers stay in the registry's own map and come out only through the
 * framework.
 */
export type RegisteredWcVendorPlugin = Omit<WcVendorPlugin, "operations"> & {
  operations: WcVendorOperationInfoMap;
};

export type WcVendorSecretNameRequirement = "required" | "optional" | "none";

export interface WcVendorPlugin extends BasePluginMetadata {
  endpointPolicy?: WcEndpointPolicy;
  /** All network paths use the framework capability. Omit for SDK/browser
   * transports: an active allowlist must refuse these until adapted. */
  httpTransport?: "webclient";
  /**
   * Generic credential-reference contract. The framework owns the editable
   * secret-name field, resolves its value, and supplies both through context.
   * Vendors only own the format of the resolved value.
   */
  credential: {
    secretName: WcVendorSecretNameRequirement;
    /**
     * Safe, non-secret instructions describing the value the named secret must
     * contain. May include placeholder-only examples and is sent to the admin
     * configuration editor; it must never contain or resolve a secret value.
     */
    setupGuidance?: string;
    /**
     * Optional placeholder-only credential example displayed as structured
     * text beside Secret Name. Must never contain a real secret value.
     */
    setupExample?: string;
  };
  /**
   * Client component id (`"<plugin-id>:<Component>"`) for the auto-discovered
   * add-a-payment-method form, resolved through the client wc-vendors
   * component registry.
   */
  addComponentId?: string;
  payComponentId?: string;
  /**
   * Catalog of payment method types this provider supports, surfaced to the
   * provider-generic payment-types editor. The admin picks from this list per
   * config; the chosen ids are stored on the config's `data.paymentTypes` and
   * drive the setup flow. Kept on the plugin so the editor stays
   * provider-agnostic (no hardcoded provider knowledge in the UI).
   */
  supportedPaymentTypes?: PaymentTypeOption[];
  /** Explicit checkout-save capability, distinct from standalone method setup. */
  reusableCheckoutPaymentTypes?: string[];

  /**
   * Per-plugin configuration fields. Rendered by the generic admin config form
   * once this plugin is selected and stored inside the config's `data` json
   * (no schema change). Reuses the shared field descriptor
   * (name/label/type/required). The generic create/update path enforces
   * `required`; provider-specific format checks (e.g. Stripe's `pk_` prefix)
   * belong in {@link validateConfig}. A provider with no extra fields (e.g. the
   * dummy gateway) simply omits this.
   */
  configFields?: PluginConfigEnvelopeField[];
  /**
   * Optional provider-specific validation of the config `data` beyond the
   * generic required-field check (which the unified routes apply from
   * {@link configFields}). Return `{ valid: false, errors }` to reject the
   * save. Used by Stripe to require a `pk_`-prefixed publishable key.
   */
  validateConfig?(data: Record<string, unknown>): PluginValidationResult;

  // --- Provider-only behaviour (no storage/DB access) --------------------
  /**
   * The outside system this plugin talks to, in the vocabulary the maintenance
   * guard and the web client framework share.
   *
   * Naming one puts every operation this plugin declares on the framework: the
   * call is refused during maintenance, gated on a writable database when the
   * operation says so, and counted on the web client usage figures.
   *
   * Omitting it says there is no outside system — the in-app testing gateway
   * synthesizes every answer in-process. There is nothing to refuse, nothing to
   * count, and no vendor to name; inventing one would put a service the site
   * does not talk to into the one list the guard and the framework share.
   */
  service?: WcService;

  /**
   * What this plugin can do. Declared, not implemented-or-stubbed: see
   * {@link WcVendorOperations}.
   *
   * This is the shape a plugin FILE writes, handler and all. It is not the
   * shape anything gets back: `registerWcVendorPlugin` keeps the handlers in
   * the registry's own map and registers a {@link RegisteredWcVendorPlugin}
   * whose operations only describe themselves. So the only way to run one is
   * `wcRequest({ vendor, operation, args })`, which resolves the connection
   * and the credential, refuses during maintenance, gates on a writable
   * database when the operation says so, counts the call, and answers rather
   * than crashing when a vendor does not declare the operation asked for.
   */
  operations: WcVendorOperationMap;
}

export interface WcVendorManifestEntry {
  effectiveDestinationPolicy?: import("@shared/webclient-destination-policy").WcVendorDestinationPolicyView;
  endpointPolicy?: WcEndpointPolicy;
  id: string;
  name: string;
  description?: string;
  requiredComponent?: string;
  addComponentId?: string;
  payComponentId?: string;
  credential: WcVendorPlugin["credential"];
  operations: Array<{
    id: string;
    description: string;
    needsWritableDatabase: boolean;
    externalSideEffect: boolean;
    cacheMode: "cached" | "uncached";
    manualRun?: {
      argsSchema: JsonSchema;
      uiSchema?: UiSchema;
      effect: "read" | "write";
    };
  }>;
}
