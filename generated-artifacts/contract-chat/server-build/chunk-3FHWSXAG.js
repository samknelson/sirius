import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// components/contract-chat/shared/components.ts
var components;
var init_components = __esm({
  "components/contract-chat/shared/components.ts"() {
    "use strict";
    components = [
      {
        id: "contract.chat",
        name: "Contract Chat",
        description: "Contract-specific chat through configurable webclient vendors, including a local dummy for testing.",
        enabledByDefault: false,
        category: "contract",
        dependsOnComponents: ["contract"]
      },
      {
        id: "contract.chat.foray",
        name: "Contract Chat \u2014 Foray",
        description: "Bearer-authenticated Foray service for contract chat, catalog, search, routing and feedback.",
        enabledByDefault: false,
        category: "contract.chat",
        dependsOnComponents: ["contract.chat"]
      }
    ];
  }
});

// components/freeman/shared/components.ts
var components2;
var init_components2 = __esm({
  "components/freeman/shared/components.ts"() {
    "use strict";
    components2 = [
      {
        id: "sitespecific.freeman",
        name: "Freeman Customization",
        description: "Custom functionality for Freeman",
        enabledByDefault: false,
        category: "site-specific",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./components/freeman/shared/schema/sitespecific/freeman/schema.ts",
          tables: ["sitespecific_freeman_crewleads"]
        }
      },
      {
        id: "sitespecific.freeman.edls_migrate",
        name: "Freeman EDLS Migration",
        description: "Migration of EDLS data from Freeman's legacy system",
        enabledByDefault: false,
        category: "site-specific",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./components/freeman/shared/schema/sitespecific/freeman/edls-migrate-schema.ts",
          tables: ["sitespecific_freeman_edls_migrate"]
        },
        dependsOnComponents: ["edls", "sitespecific.freeman"]
      },
      {
        id: "sitespecific.freeman.authorization",
        name: "Freeman Authorization",
        description: "Bearer authorization service for Freeman integrations",
        enabledByDefault: false,
        category: "site-specific"
      }
    ];
  }
});

// shared/generated/component-packages.ts
var packageComponents, componentPackageIds;
var init_component_packages = __esm({
  "shared/generated/component-packages.ts"() {
    "use strict";
    init_components();
    init_components2();
    packageComponents = [...components, ...components2];
    componentPackageIds = Object.fromEntries([...components.map((c) => [c.id, "contract-chat"]), ...components2.map((c) => [c.id, "freeman"])]);
  }
});

// shared/components.ts
function getAllComponents() {
  return componentRegistry;
}
function getComponentById(id) {
  return componentRegistry.find((component) => component.id === id);
}
function getComponentsByCategory(category) {
  return componentRegistry.filter((component) => component.category === category);
}
function getParentComponentId(componentId) {
  const lastDotIndex = componentId.lastIndexOf(".");
  if (lastDotIndex === -1) {
    return null;
  }
  return componentId.substring(0, lastDotIndex);
}
function getAncestorComponentIds(componentId) {
  const ancestors = [];
  let current = getParentComponentId(componentId);
  while (current !== null) {
    ancestors.push(current);
    current = getParentComponentId(current);
  }
  return ancestors;
}
function getComponentVariableName(componentId) {
  return `component_${componentId}`;
}
function getComponentSchemaStateVariableName(componentId) {
  return `component_schema_state_${componentId}`;
}
function getSchemaManagingComponents() {
  return componentRegistry.filter((c) => c.managesSchema && c.schemaManifest);
}
function getDescendantComponentIds(componentId) {
  const prefix = componentId + ".";
  return componentRegistry.filter((c) => c.id.startsWith(prefix)).map((c) => c.id);
}
var componentRegistry, installedComponentIds;
var init_components3 = __esm({
  "shared/components.ts"() {
    init_component_packages();
    componentRegistry = [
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
        // preserved on re-enable. Mirrors how internationalization.weglot seeds
        // its client-injection rows.
        pluginConfigs: [
          {
            pluginKind: "wc-vendors",
            pluginId: "stripe",
            siriusId: "auto.ledger.stripe.default",
            name: "Stripe (Default)",
            data: { secretName: "STRIPE_DEFAULT" }
          }
        ]
      },
      {
        id: "ledger.dummy_gateway",
        name: "Dummy Gateway (Testing)",
        description: "A fake payment gateway for exercising the full payment-method lifecycle without real provider credentials. Accepts a hand-typed test card and stores only its brand, expiry, and last 4 digits.",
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
            data: { secretName: "DUMMY_GATEWAY", paymentTypes: ["card"] }
          }
        ]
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
        id: "grievance",
        name: "Grievance",
        description: "Functionality for tracking and managing grievances",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 16,
          schemaPath: "./shared/schema/grievance/schema.ts",
          tables: ["options_grievance_status", "options_grievance_category", "options_grievance_steps", "options_grievance_complaints", "options_grievance_remedies", "options_grievance_roles", "grievances", "grievance_workers", "grievance_employers", "grievance_users", "grievance_complaints", "grievance_remedies", "grievance_steps_denorm", "grievance_timeline_templates", "grievance_timeline_template_steps", "grievance_name_denorm", "grievance_status_history"]
        }
      },
      {
        id: "grievance.settlement",
        name: "Grievance Settlement",
        description: "Tracking settlements recorded against grievances. Requires the Grievance component to be enabled \u2014 settlements reference grievance records.",
        enabledByDefault: false,
        category: "grievance",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/grievance/settlement-schema.ts",
          tables: ["options_grievance_settlement_type", "grievance_settlements"],
          dependsOnComponents: ["grievance"]
        }
      },
      {
        id: "grievance.contract",
        name: "Grievance Contract",
        description: "Linking grievances to contract sections. Requires the Grievance and Contract components to be enabled \u2014 its foreign keys reference the grievances and contract_sections tables.",
        enabledByDefault: false,
        category: "grievance",
        managesSchema: true,
        schemaManifest: {
          version: 2,
          schemaPath: "./shared/schema/grievance/contract-schema.ts",
          tables: ["grievance_contract_sections", "grievance_contracts"],
          dependsOnComponents: ["grievance", "contract"]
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
        id: "sitespecific.gbhet",
        name: "GBHET Customization",
        description: "Custom functionality for GBHET",
        enabledByDefault: false,
        category: "site-specific"
      },
      {
        id: "sitespecific.gbhet.legal",
        name: "GBHET Legal Benefit",
        description: "Custom legal benefit functionality for GBHET",
        enabledByDefault: false,
        category: "sitespecific.gbhet"
      },
      {
        id: "sitespecific.gbhet.pension",
        name: "GBHET VDB Pension",
        description: "Variable Defined Benefit pension module for GBHET (plan years, accrual tiers, AI/payout/early retirement factors, share values, employer plans, interest rates)",
        enabledByDefault: false,
        category: "sitespecific.gbhet",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/sitespecific/gbhet-pension/schema.ts",
          tables: [
            "gbhet_pension_benefit_schedules",
            "gbhet_pension_accrual_tiers",
            "gbhet_pension_annual_summary",
            "gbhet_pension_share_values",
            "gbhet_pension_plan_years",
            "gbhet_pension_employer_plans",
            "gbhet_pension_ai_factors",
            "gbhet_pension_payout_factors",
            "gbhet_pension_early_retirement_factors",
            "gbhet_pension_interest_rates"
          ]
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
        id: "sitespecific.hta",
        name: "HTA Customization",
        description: "Custom functionality for Hospitality Training Academy",
        enabledByDefault: false,
        category: "site-specific"
      },
      {
        id: "employer.login",
        name: "Employer Login",
        description: "Ability for employers to log in",
        enabledByDefault: false,
        category: "authentication",
        permissions: [
          {
            key: "employer",
            description: "Employer level access"
          },
          {
            key: "employer.manage",
            description: "Manage user accounts for employer contacts"
          }
        ]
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
        id: "worker.login",
        name: "Worker Login",
        description: "Ability for workers to log in",
        enabledByDefault: false,
        category: "authentication",
        permissions: [
          {
            key: "worker",
            description: "Worker level access"
          }
        ]
      },
      {
        id: "worker.steward",
        name: "Shop Stewards",
        description: "Ability to designate workers as shop stewards",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/worker/steward/schema.ts",
          tables: ["worker_steward_assignments"]
        },
        permissions: [
          {
            key: "worker.steward",
            description: "Access to shop steward functionality for workers"
          }
        ]
      },
      {
        id: "worker.skills",
        name: "Worker Skills",
        description: "Management of worker skills and qualifications",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/worker/skills/schema.ts",
          tables: ["options_skills", "worker_skills"]
        }
      },
      {
        id: "worker.certifications",
        name: "Worker Certifications",
        description: "Management of worker certifications and credentials",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/worker/certifications/schema.ts",
          tables: ["options_certifications", "worker_certifications"]
        }
      },
      {
        id: "worker.badges",
        name: "Worker Badges",
        description: "Worker badges awarded through system activity and maintained by denorm plugins",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/worker/badges/schema.ts",
          tables: ["options_worker_badge_types", "worker_badges_denorm"]
        }
      },
      {
        id: "worker.ratings",
        name: "Worker Ratings",
        description: "Management of worker performance ratings",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/worker/ratings/schema.ts",
          tables: ["options_worker_ratings", "worker_ratings"]
        }
      },
      {
        id: "worker.tos",
        name: "Time Off Sick",
        description: "Tracking of worker unplanned absences (Time Off Sick)",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/worker/tos/schema.ts",
          tables: ["worker_tos"]
        }
      },
      {
        id: "worker.aat",
        name: "Worker Access Tokens",
        description: "Per-worker access token (UUID) and access code",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/worker/aat/schema.ts",
          tables: ["worker_aat"]
        }
      },
      {
        id: "worker.relations",
        name: "Worker Relations",
        description: "Management of relationships between workers",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/worker/relations/schema.ts",
          tables: ["options_worker_relation_type", "worker_relations"]
        }
      },
      {
        id: "trust.providers.login",
        name: "Trust Provider Login",
        description: "Ability for trust provider contacts to log in",
        enabledByDefault: false,
        category: "authentication",
        permissions: [
          {
            key: "trust.provider",
            description: "Provider level access"
          },
          {
            key: "trust.provider.manage",
            description: "Manage provider user accounts"
          },
          {
            key: "trust.provider.ledger",
            description: "Access to provider ledger functionality for provider users"
          }
        ]
      },
      {
        id: "trust.providers",
        name: "Trust Providers",
        description: "Management and tracking of trust providers",
        enabledByDefault: false,
        category: "core"
      },
      {
        id: "trust.providers.edi",
        name: "Provider Data Interchange",
        description: "Data interchange functionality for trust providers (EDI file plugin configs and delivery)",
        enabledByDefault: false,
        category: "trust.providers",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/trust/provider-edi-schema.ts",
          tables: ["plugin_configs_trust_provider_edi"],
          dependsOnComponents: ["system.sftp.client"]
        }
      },
      {
        id: "trust.benefits",
        name: "Trust Benefits",
        description: "Management of trust benefits and eligibility",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/trust/benefit-eligibility-schema.ts",
          tables: ["plugin_configs_benefit_eligibility", "trust_wmb_events"]
        }
      },
      {
        id: "trust.benefits.scan",
        name: "Trust Benefit Scan",
        description: "Automated scanning for worker benefit eligibility",
        enabledByDefault: false,
        category: "trust.benefits"
      },
      {
        id: "trust.benefits.eligibility.exemptions",
        name: "Eligibility Exemptions",
        description: "Exempt individual members from specified eligibility plugins",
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
          version: 1,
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
        id: "dispatch.fore",
        name: "Dispatch Forepersons",
        description: "Track Forepersons designated on dispatch jobs",
        enabledByDefault: false,
        category: "dispatch",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/dispatch/fore-schema.ts",
          tables: ["dispatch_job_fore"],
          dependsOnComponents: ["dispatch"]
        }
      },
      {
        id: "dispatch.facility",
        name: "Dispatch Facilities",
        description: "Link dispatch jobs to facilities",
        enabledByDefault: false,
        category: "dispatch",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/dispatch/facility-schema.ts",
          tables: ["dispatch_job_facility"],
          dependsOnComponents: ["dispatch", "facility"]
        }
      },
      {
        id: "dispatch.department",
        name: "Dispatch Departments",
        description: "Worker department preferences and job departments for dispatch",
        enabledByDefault: false,
        category: "dispatch",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/dispatch/department-schema.ts",
          tables: ["worker_dispatch_department", "dispatch_job_department"],
          dependsOnComponents: ["dispatch"]
        }
      },
      {
        id: "dispatch.bullpen",
        name: "Dispatch Bullpen",
        description: "Bullpen functionality for dispatch job types (host/shared bullpens tied to event types)",
        enabledByDefault: false,
        category: "dispatch",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/dispatch/bullpen-schema.ts",
          tables: ["dispatch_job_event"],
          dependsOnComponents: ["dispatch"]
        }
      },
      {
        id: "dispatch.dnc",
        name: "Dispatch Do Not Call",
        description: "Do Not Call list management for dispatch",
        enabledByDefault: false,
        category: "dispatch",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/dispatch/dnc-schema.ts",
          tables: ["worker_dispatch_dnc"]
        },
        permissions: [
          { key: "worker", description: "Worker access to their own data" }
        ],
        policies: [
          {
            id: "worker.dispatch.dnc.view",
            description: "View DNC records associated with the user's worker or employer",
            scope: "entity",
            entityType: "worker.dispatch.dnc",
            rules: [
              { permission: "staff" }
            ]
          },
          {
            id: "worker.dispatch.dnc.edit",
            description: "Edit DNC records - workers edit type='worker', employers edit type='employer'",
            scope: "entity",
            entityType: "worker.dispatch.dnc",
            rules: [
              { permission: "staff" }
            ]
          }
        ]
      },
      {
        id: "dispatch.asi",
        name: "Auto Sign-In",
        description: "Auto Sign-In tracking for dispatch workers",
        enabledByDefault: false,
        category: "dispatch",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/dispatch/asi-schema.ts",
          tables: ["worker_dispatch_asi"]
        },
        permissions: [
          {
            key: "worker.dispatch.asi",
            description: "Access to Auto Sign-In dispatch functionality"
          }
        ]
      },
      {
        id: "dispatch.hfe",
        name: "Dispatch Employer Priority",
        description: "Employer Priority management for dispatch",
        enabledByDefault: false,
        category: "dispatch",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/dispatch/hfe-schema.ts",
          tables: ["worker_dispatch_hfe"]
        }
      },
      {
        id: "dispatch.ban",
        name: "Dispatch Ban",
        description: "Excludes workers with active dispatch bans from dispatch eligibility",
        enabledByDefault: false,
        category: "dispatch"
      },
      {
        id: "dispatch.eba",
        name: "Employed but Available",
        description: "Tracks workers who are employed but available for dispatch",
        enabledByDefault: false,
        category: "dispatch",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/dispatch/eba-schema.ts",
          tables: ["worker_dispatch_eba"]
        }
      },
      {
        id: "dispatch.singleshift",
        name: "Single Shift Dispatch",
        description: "Manages single-shift dispatch assignments for workers",
        enabledByDefault: false,
        category: "dispatch"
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
      {
        id: "debug",
        name: "Debug",
        description: "Debug tools and developer utilities",
        enabledByDefault: false,
        category: "developer",
        permissions: [
          { key: "debug", description: "Access to debug tools and raw data viewers" }
        ]
      },
      {
        id: "edls",
        name: "Employer Day Labor Scheduler",
        description: "Day labor scheduling functionality for employers",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/edls/schema.ts",
          tables: ["options_edls_tasks", "options_edls_show_status", "edls_sheets", "edls_crews", "edls_assignments", "worker_edls"],
          dependsOnComponents: ["dispatch.job_group", "facility"]
        },
        permissions: [
          { key: "edls.manager", description: "Full EDLS management access" },
          { key: "edls.coordinator", description: "EDLS coordination and scheduling access" },
          { key: "edls.supervisor", description: "EDLS supervisory access" },
          { key: "edls.reader", description: "Read-only access to EDLS data" },
          { key: "edls.worker.advisor", description: "Worker advisor access for EDLS" }
        ],
        // The Sheet Export v1 web service. Materialized on enable (and at boot for
        // an already-enabled component), deactivated on disable. Configuration ids
        // are minted per database, so the alias is the only address that is the
        // same in every environment — it ships by default for that reason.
        pluginConfigs: [
          {
            pluginKind: "web-service",
            pluginId: "edls-sheet-export-v1",
            siriusId: "auto.edls.sheet-export-v1",
            name: "EDLS Sheet Export v1",
            data: { alias: "edls-sheet-export-v1" }
          }
        ]
      },
      ...packageComponents,
      {
        id: "sitespecific.t631.client",
        name: "Teamsters 631 Client",
        description: "Client connection to the Teamsters 631 site",
        enabledByDefault: false,
        category: "site-specific"
      },
      {
        id: "sitespecific.t631.interviews",
        name: "Teamsters 631 Interviews",
        description: "Job interview tracking for Teamsters 631",
        enabledByDefault: false,
        category: "site-specific",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/sitespecific/t631/interviews-schema.ts",
          tables: ["sitespecific_t631_job_interviews"],
          dependsOnComponents: ["dispatch"]
        }
      },
      {
        id: "sitespecific.bao",
        name: "BAO Customization",
        description: "Custom functionality for Unite Here Local 11 Health Benefits Administration",
        enabledByDefault: false,
        category: "site-specific",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/sitespecific/bao/schema.ts",
          tables: ["sitespecific_bao_employer_immediate_eligibility"]
        }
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
      {
        id: "internationalization",
        name: "Internationalization",
        description: "Umbrella feature flag for translation and localization providers.",
        enabledByDefault: false,
        category: "core"
      },
      {
        id: "internationalization.weglot",
        name: "Weglot Translation",
        description: "Injects the Weglot SDK and initializer so site content can be translated on the fly.",
        enabledByDefault: false,
        category: "internationalization",
        pluginConfigs: [
          {
            pluginKind: "client-injection",
            pluginId: "weglot-sdk",
            siriusId: "auto.internationalization.weglot.sdk",
            name: "Weglot SDK",
            ordering: 10
          },
          {
            pluginKind: "client-injection",
            pluginId: "weglot-init",
            siriusId: "auto.internationalization.weglot.init",
            name: "Weglot Initialization",
            ordering: 20
          }
        ]
      },
      {
        id: "system.session_history",
        name: "Session History",
        description: "Persistent history of user login sessions",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/system/session-history-schema.ts",
          tables: ["session_history"]
        }
      },
      {
        id: "system.sftp.client",
        name: "SFTP Client",
        description: "SFTP client for secure file transfers",
        enabledByDefault: false,
        category: "core",
        managesSchema: true,
        schemaManifest: {
          version: 1,
          schemaPath: "./shared/schema/system/sftp-client-schema.ts",
          tables: ["sftp_client_destinations"]
        }
      }
    ];
    installedComponentIds = /* @__PURE__ */ new Set();
    for (const component of componentRegistry) {
      if (installedComponentIds.has(component.id)) throw new Error(`Duplicate installed component id: ${component.id}`);
      installedComponentIds.add(component.id);
    }
  }
});

export {
  componentPackageIds,
  init_component_packages,
  componentRegistry,
  getAllComponents,
  getComponentById,
  getComponentsByCategory,
  getParentComponentId,
  getAncestorComponentIds,
  getComponentVariableName,
  getComponentSchemaStateVariableName,
  getSchemaManagingComponents,
  getDescendantComponentIds,
  init_components3 as init_components
};
