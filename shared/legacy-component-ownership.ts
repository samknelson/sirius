/**
 * Historical compatibility data, NOT executable component definitions.
 * These tables predate optional source discovery and may have no ownership or
 * component_schema_state record. Recognize exact retained tables even on an
 * upgrade that first omits their source. Never create/drop tables or flip flags.
 */
export const legacyCoreComponentTables: Readonly<Record<string, readonly string[]>> = {
  contract: ["contracts", "contract_articles", "contract_sections"],
  cardcheck: ["cardcheck_definitions", "cardchecks"],
  bulk: ["bulk_messages", "bulk_messages_email", "bulk_messages_sms", "bulk_messages_postal", "bulk_messages_inapp", "bulk_participants"],
  "trust.providers": ["options_trust_provider_type", "trust_providers", "trust_provider_contacts"],
  "trust.benefits": [
    "options_trust_benefit_type", "options_color", "trust_benefits", "trust_wmb",
    "plugin_configs_benefit_eligibility", "trust_wmb_events", "worker_benefit_role_history_denorm",
    "coverage_readiness_work",
  ],
  "trust.benefits.scan": ["trust_wmb_scan_status", "trust_wmb_scan_queue"],
  "trust.benefits.eligibility.exemptions": ["trust_benefit_eligibility_exemptions"],
  "trust.elections": ["worker_trust_elections"],
};
