import { optionalComponents } from "./generated/optional-components";

export interface ComponentPermission {
  key: string;
  description: string;
}

export interface ComponentPolicy {
  id: string;
  description: string;
  scope: 'route' | 'entity';
  entityType?: string;
  rules: ComponentPolicyRule[];
}

export interface ComponentPolicyRuleAttribute {
  path: string;
  op: 'eq' | 'neq';
  value: string | number | boolean;
}

export interface ComponentPolicyRule {
  permission?: string;
  anyPermission?: string[];
  allPermissions?: string[];
  component?: string;
  policy?: string;
  authenticated?: boolean;
  attributes?: ComponentPolicyRuleAttribute[];
}

/**
 * A `plugin_configs` row a component owns and materializes through its
 * enable/disable lifecycle (Task #397). On enable the row is created if
 * missing (keyed by its stable {@link siriusId}) else re-activated
 * (`enabled = true`) while preserving any admin edits to name/ordering/data.
 * On disable the row is set `enabled = false` and retained so edits survive a
 * disable/enable cycle. The `auto.<componentId>.<localId>` siriusId scheme
 * marks the row as component-owned.
 */
export interface ComponentManagedPluginConfig {
  /** PluginKind discriminator, e.g. "client-injection". */
  pluginKind: string;
  /** Registered impl id, e.g. "stripe". */
  pluginId: string;
  /** Stable, unique, editable identifier. Use `auto.<componentId>.<localId>`. */
  siriusId: string;
  /** Initial display name (admin may rename; preserved on re-enable). */
  name?: string;
  /** Initial ordering (admin may change; preserved on re-enable). */
  ordering?: number;
  /** Initial editable settings payload (admin may edit; preserved on re-enable). */
  data?: Record<string, unknown>;
}

export interface ComponentDefinition {
  id: string;
  name: string;
  description: string;
  enabledByDefault: boolean;
  category?: string;
  managesSchema?: boolean;
  schemaManifest?: ComponentSchemaManifest;
  permissions?: ComponentPermission[];
  policies?: ComponentPolicy[];
  /**
   * Plugin configs this component owns and materializes via its lifecycle.
   * See {@link ComponentManagedPluginConfig}.
   */
  pluginConfigs?: ComponentManagedPluginConfig[];
  /**
   * The ONE place a component declares the component IDs it depends on —
   * whether the link is a foreign key, raw SQL, an import, or anything else
   * that breaks when the other component is absent or off.
   *
   * - Build: discovery refuses a present component whose dependency's source
   *   is missing (core may not depend on an optional component at all).
   * - Enable: the enable flow refuses unless every listed component is enabled
   *   with its tables present.
   * - Boot: per-component migrations run dependencies first.
   *
   * The dotted-ID hierarchy (`dispatch.asi` under `dispatch`) is naming only
   * and implies NO dependency; declare the parent here if it is a real one.
   * See docs/component-dependencies.md.
   */
  dependsOnComponents?: string[];
}

export interface ComponentConfig {
  componentId: string;
  enabled: boolean;
  installed?: boolean;
  configuredEnabled?: boolean;
  /** Server-registered metadata; old consumers may ignore it. */
  definition?: ComponentDefinition;
}

export interface ComponentSchemaManifest {
  version?: number;
  schemaPath: string;
  tables: string[];
}

export type ComponentTableStatus = "active" | "dropped" | "pending" | "error";

export interface ComponentTableState {
  tableName: string;
  status: ComponentTableStatus;
  appliedAt: string | null;
  droppedAt: string | null;
  checksum: string;
  errorMessage?: string;
}

export interface ComponentSchemaDrift {
  lastCheckAt: string;
  hasUnexpectedTables: boolean;
  hasMissingTables: boolean;
  details: string[];
}

export interface ComponentSchemaState {
  manifestVersion: number;
  lastSyncedAt: string;
  tables: ComponentTableState[];
  drift: ComponentSchemaDrift | null;
  /**
   * Highest per-component migration version that has been applied to this
   * deployment. Missing/absent is treated as 0. This counter PERSISTS across
   * component disable/enable cycles, so re-enabling a component whose tables
   * were retained will not re-run migrations it has already applied.
   *
   * Per-component migrations live under
   * `scripts/migrate/components/<component-id>/` and are registered via
   * `registerComponentMigration(componentId, migration)`.
   */
  migrationVersion?: number;
  /**
   * Optional audit trail of applied per-component migrations. Each entry is
   * appended after a successful `up()`. Older deployments will not have this
   * field; downstream consumers must treat it as optional.
   */
  migrationsApplied?: { version: number; name: string; appliedAt: string }[];
}

// Central registry of all available components
export const componentRegistry: ComponentDefinition[] = [
  {
    id: "system.mask_mode",
    name: "Mask Mode",
    description: "Optional screen-only masking of structured personal fields in the normal application. Admin-controlled per login; no records or permissions change. Raw responses, downloads and unstructured content remain visible. Disabling ends screen masking, not sessions.",
    enabledByDefault: false,
    category: "core",
  },
  {
    id: "worker.comms_compliance",
    name: "Worker Comms Compliance",
    description: "Track tagged communications for defined worker populations and identify distribution gaps.",
    enabledByDefault: false,
    category: "core",
  },
  {
    id: "ledger",
    name: "Ledger",
    description: "Functionality for tracking charges and payments",
    enabledByDefault: false,
    category: "core",
    permissions: [
      {
        key: "employer.ledger",
        description: "Access to employer ledger functionality for employer users"
      },
      {
        key: "worker.ledger",
        description: "Access to worker ledger functionality for worker users"
      },
      {
        key: "worker.ledger.pay",
        description: "Pay worker ledger balances online"
      },
      {
        key: "worker.ledger.methods",
        description: "Manage worker saved payment methods"
      },
      {
        key: "employer.ledger.pay.own",
        description: "Pay balances for all employers currently assigned to your contact, using existing methods or one-time payments; does not allow saving or managing methods"
      },
      {
        key: "employer.ledger.methods.manage.own",
        description: "Save, remove and change default payment methods for all employers currently assigned to your contact; does not authorize payment"
      }
    ]
  },
  {
    id: "ledger.stripe",
    name: "Stripe Integration",
    description: "Integration with the Stripe payment processing system",
    enabledByDefault: false,
    category: "ledger",
    // Seed a default wc-vendors config naming the secret that holds the
    // Stripe API credentials. Materialized on enable (and at boot for an
    // already-enabled component); admin edits to name/ordering/data are
    // preserved on re-enable.
    pluginConfigs: [
      {
        pluginKind: "wc-vendors",
        pluginId: "stripe",
        siriusId: "auto.ledger.stripe.default",
        name: "Stripe (Default)",
         data: {
           secretName: "STRIPE_DEFAULT",
           webhookSecretName: "STRIPE_WEBHOOK_SECRET",
         },
      },
    ],
  },
  {
    id: "ledger.dummy_gateway",
    name: "Dummy Gateway (Testing)",
    description:
      "A fake payment gateway for exercising the full payment-method lifecycle without real provider credentials. Accepts a hand-typed test card and stores only its brand, expiry, and last 4 digits.",
    enabledByDefault: false,
    category: "ledger",
    // Seed a default wc-vendors config. It names a DUMMY_GATEWAY secret to
    // exercise the secret-naming path, but the dummy plugin opts out of
    // actually requiring the secret to be set (requiresSecret: false on the
    // plugin), so the gateway works whether or not the env var exists.
    pluginConfigs: [
      {
        pluginKind: "wc-vendors",
        pluginId: "dummy",
        siriusId: "auto.ledger.dummy_gateway.default",
        name: "Dummy (Default)",
        data: { secretName: "DUMMY_GATEWAY", paymentTypes: ["card"] },
      },
    ],
  },
  {
    id: "ledger.payment.batch",
    name: "Payment Batches",
    description: "Batch creation and management of payments",
    enabledByDefault: false,
    category: "ledger",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/ledger/payment-batch/schema.ts",
      tables: ["ledger_payment_batches", "ledger_payment_batch_assignments"]
    }
  },
  {
    id: "cardcheck",
    name: "Card Check",
    description: "Worker cardcheck functionality",
    enabledByDefault: false,
    category: "core",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/cardcheck/schema.ts",
      tables: ["cardcheck_definitions", "cardchecks"]
    }
  },
  {
    id: "contract",
    name: "Contract",
    description: "Management of contract text (contracts, their articles, and the sections within each article)",
    enabledByDefault: false,
    category: "core",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/contract/schema.ts",
      tables: ["contracts", "contract_articles", "contract_sections"]
    }
  },




  {
    id: "sitespecific.btu",
    name: "BTU Customization",
    description: "Custom functionality for BTU",
    enabledByDefault: false,
    category: "site-specific",
    managesSchema: true,
    schemaManifest: {
      version: 3,
      schemaPath: "./shared/schema/sitespecific/btu/schema.ts",
      tables: [
        "sitespecific_btu_csg",
        "sitespecific_btu_employer_map",
        "sitespecific_btu_school_types",
        "sitespecific_btu_regions",
        "sitespecific_btu_school_attributes",
        "btu_territories",
        "btu_territory_reps",
        "btu_territory_workers"
      ]
    }
  },
  {
    id: "sitespecific.btu.political",
    name: "BTU Political Profile",
    description: "Political representative lookup and tracking for workers using Google Civic Information API",
    enabledByDefault: false,
    category: "site-specific",
    managesSchema: true,
    schemaManifest: {
      version: 2,
      schemaPath: "./shared/schema/sitespecific/btu/political-schema.ts",
      tables: [
        "sitespecific_btu_political_officials",
        "sitespecific_btu_political_worker_reps",
        "sitespecific_btu_political_district_cache"
      ]
    }
  },
  {
    id: "employer.company",
    name: "Employer Companies",
    description: "Allows related employers to be grouped together in companies",
    enabledByDefault: false,
    category: "core",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/employer/company-schema.ts",
      tables: ["companies", "employer_companies"]
    }
  },
  {
    id: "trust.providers",
    name: "Trust Providers",
    description: "Management and tracking of trust providers",
    enabledByDefault: false,
    category: "core"
  },
  {
    id: "trust.benefits",
    name: "Trust Benefits",
    description: "Management of trust benefits and eligibility",
    enabledByDefault: false,
    category: "core",
    managesSchema: true,
    schemaManifest: {
      version: 2,
      schemaPath: "./shared/schema/trust/benefit-eligibility-schema.ts",
      tables: [
        "plugin_configs_benefit_eligibility",
        "trust_wmb_events",
        "worker_benefit_role_history_denorm",
      ]
    }
  },
  {
    id: "trust.benefits.scan",
    name: "Trust Benefit Scan",
    description: "Automated scanning for worker benefit eligibility",
    dependsOnComponents: ["trust.benefits"],
    enabledByDefault: false,
    category: "trust.benefits"
  },
  {
    id: "trust.benefits.eligibility.exemptions",
    name: "Eligibility Exemptions",
    description: "Exempt individual members from specified eligibility plugins",
    dependsOnComponents: ["trust.benefits"],
    enabledByDefault: false,
    category: "trust.benefits.eligibility",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/trust/eligibility-exemptions-schema.ts",
      tables: ["trust_benefit_eligibility_exemptions"]
    }
  },
  {
    id: "trust.elections",
    name: "Trust Elections",
    description: "Worker elections (stub)",
    enabledByDefault: false,
    category: "core",
    managesSchema: true,
    schemaManifest: {
      version: 3,
      schemaPath: "./shared/schema/trust/elections-schema.ts",
      tables: ["worker_trust_elections"]
    }
  },
  {
    id: "event",
    name: "Events",
    description: "In-person and virtual events that contacts can register for",
    enabledByDefault: false,
    category: "core"
  },
  {
    id: "bargainingunits",
    name: "Bargaining Units",
    description: "Management of bargaining units and worker associations",
    enabledByDefault: false,
    category: "core"
  },
  {
    id: "dispatch",
    name: "Dispatch",
    description: "Dispatch functionality",
    enabledByDefault: false,
    category: "core",
    managesSchema: true,
    schemaManifest: {
      version: 3,
      schemaPath: "./shared/schema/dispatch/schema.ts",
      tables: ["options_dispatch_job_type", "dispatch_jobs", "dispatches", "worker_dispatch_status", "worker_dispatch_elig_denorm", "plugin_configs_dispatch", "dispatch_job_employer_contacts"]
    },
    permissions: [
      { key: "employer.dispatch", description: "Employer access to dispatch functionality" },
      { key: "employer.dispatch.manage", description: "Employer access to manage dispatch functionality" },
      { key: "dispatch.edit", description: "Edit dispatch jobs and job types" },
      { key: "dispatch.delete", description: "Delete dispatch job types" }
    ],
    policies: [
      {
        id: "employer.dispatch",
        description: "Access dispatch functionality for associated employers",
        scope: "entity",
        entityType: "employer",
        rules: [
          { permission: "staff" },
          { permission: "employer.dispatch", policy: "employer.mine" }
        ]
      },
      {
        id: "employer.dispatch.manage",
        description: "Manage dispatch functionality for associated employers",
        scope: "entity",
        entityType: "employer",
        rules: [
          { permission: "staff" },
          { permission: "employer.dispatch.manage", policy: "employer.mine" }
        ]
      }
    ]
  },
  {
    id: "dispatch.facility",
    name: "Dispatch Facilities",
    description: "Link dispatch jobs to facilities",
    enabledByDefault: false,
    category: "dispatch",
    managesSchema: true,
    dependsOnComponents: ["dispatch", "facility"],
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/dispatch/facility-schema.ts",
      tables: ["dispatch_job_facility"]
    }
  },
  {
    id: "dispatch.job_group",
    name: "Dispatch Job Groups",
    description: "Grouping of dispatch jobs",
    enabledByDefault: false,
    category: "dispatch",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/dispatch/job-group-schema.ts",
      tables: ["dispatch_job_group"]
    }
  },
  {
    id: "facility",
    name: "Facilities",
    description: "Facility records linked to contacts, optionally synced from external systems",
    enabledByDefault: false,
    category: "core",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/facility/schema.ts",
      tables: ["facilities"]
    }
  },
  ...optionalComponents,
  {
    id: "sitespecific.bao",
    name: "BAO Customization",
    description: "Custom functionality for Unite Here Local 11 Health Benefits Administration",
    enabledByDefault: false,
    category: "site-specific",
    permissions: [
      {
        key: "bao.case.assign",
        description: "Assign BAO cases to other staff users (self-assignment never requires this)",
      },
      {
        key: "bao.dc.approve",
        description: "Approve, deny, or return queued Disability Credit cases (designated approvers)",
      },
    ],
    managesSchema: true,
    schemaManifest: {
      version: 20,
      schemaPath: "./shared/schema/sitespecific/bao/schema.ts",
      tables: [
        "open_enrollment_windows",
        "sitespecific_bao_employer_immediate_eligibility",
        "sitespecific_bao_employer_rates",
        "sitespecific_bao_rate_sources",
        "sitespecific_bao_rate_source_employers",
        "sitespecific_bao_distance_cache",
        "options_bao_cobra_status",
        "options_bao_cobra_qualifying_event",
        "sitespecific_bao_cobra_rates",
        "sitespecific_bao_cobra_cases",
        "sitespecific_bao_dp_rates",
        "sitespecific_bao_ee_contribution_rates",
        "sitespecific_bao_premium_rates",
        "sitespecific_bao_premium_files",
        "sitespecific_bao_premium_file_rows",
        "sitespecific_bao_withholding_allocations",
        "options_sitespecific_bao_notes_tag_types",
        "options_sitespecific_bao_notes_tags",
        "sitespecific_bao_notes_tags",
        "options_bao_case_status",
        "options_bao_case_type",
        "options_bao_case_resolution",
        "options_bao_appeal_denial_reason",
        "sitespecific_bao_cases",
        "sitespecific_bao_appeal_details",
        "sitespecific_bao_case_notes",
        "sitespecific_bao_case_comms",
        "sitespecific_bao_case_documents",
        "sitespecific_bao_dc_cases",
        "sitespecific_bao_dc_case_months",
        "sitespecific_bao_dc_denial_letters",
        "sitespecific_bao_dc_documents",
        "sitespecific_bao_dc_events"
      ]
    }
  },
  {
    id: "sitespecific.bao.s1migration",
    name: "S1 Migration Dashboard",
    description:
      "Read-only pre-flight and results dashboard for the S1 → S2 data migration: staging mirror status, sirius_id collision pre-scan, loader run reports with reject tables, and parity results. Execution stays in the CLI runbook (scripts/s1-migration/RUNBOOK.md); this component only observes.",
    enabledByDefault: false,
    category: "site-specific"
  },
  {
    id: "bulk",
    name: "Bulk Messaging",
    description: "Bulk messaging functionality",
    enabledByDefault: false,
    category: "core",
    managesSchema: true,
    schemaManifest: {
      version: 1,
      schemaPath: "./shared/schema/bulk/schema.ts",
      tables: ["bulk_messages", "bulk_messages_email", "bulk_messages_sms", "bulk_messages_postal", "bulk_messages_inapp", "bulk_participants"]
    },
    permissions: [
      { key: "staff.bulk", description: "Access to bulk messaging functionality" }
    ]
  },
];

const installedComponentIds = new Set<string>();
for (const component of componentRegistry) {
  if (installedComponentIds.has(component.id)) throw new Error(`Duplicate installed component id: ${component.id}`);
  installedComponentIds.add(component.id);
}

/**
 * Get all registered components
 */
export function getAllComponents(): ComponentDefinition[] {
  return componentRegistry;
}

/**
 * Get a component by ID
 */
export function getComponentById(id: string): ComponentDefinition | undefined {
  return componentRegistry.find(component => component.id === id);
}

/**
 * Get components by category
 */
export function getComponentsByCategory(category: string): ComponentDefinition[] {
  return componentRegistry.filter(component => component.category === category);
}

/**
 * The dotted-ID hierarchy is naming/grouping only and implies NO dependency;
 * dependencies are declared in `dependsOnComponents` (docs/component-dependencies.md).
 *
 * Get the parent component ID from a component ID
 * For example: "worker.skills" -> "worker"
 *              "ledger.stripe" -> "ledger"
 *              "ledger" -> null
 */
export function getParentComponentId(componentId: string): string | null {
  const lastDotIndex = componentId.lastIndexOf('.');
  if (lastDotIndex === -1) {
    return null;
  }
  return componentId.substring(0, lastDotIndex);
}

/**
 * Get all ancestor component IDs for a component
 * For example: "a.b.c" -> ["a.b", "a"]
 *              "ledger.stripe" -> ["ledger"]
 */
export function getAncestorComponentIds(componentId: string): string[] {
  const ancestors: string[] = [];
  let current = getParentComponentId(componentId);
  
  while (current !== null) {
    ancestors.push(current);
    current = getParentComponentId(current);
  }
  
  return ancestors;
}

/**
 * Get the variable name for a component's enabled state
 * For example: "sitespecific.btu" -> "component_sitespecific.btu"
 */
export function getComponentVariableName(componentId: string): string {
  return `component_${componentId}`;
}

/**
 * Get the variable name for a component's schema state
 * For example: "sitespecific.btu" -> "component_schema_state_sitespecific.btu"
 */
export function getComponentSchemaStateVariableName(componentId: string): string {
  return `component_schema_state_${componentId}`;
}

/**
 * Get all components that manage schemas
 */
export function getSchemaManagingComponents(): ComponentDefinition[] {
  return componentRegistry.filter(c => c.managesSchema && c.schemaManifest);
}

/**
 * Get all descendant component IDs for a component
 * For example: "dispatch" -> ["dispatch.dnc", "dispatch.hfe", "dispatch.status"]
 *              "dispatch" -> ["dispatch.asi", "dispatch.dnc", ...]
 */
export function getDescendantComponentIds(componentId: string): string[] {
  const prefix = componentId + '.';
  return componentRegistry
    .filter(c => c.id.startsWith(prefix))
    .map(c => c.id);
}
