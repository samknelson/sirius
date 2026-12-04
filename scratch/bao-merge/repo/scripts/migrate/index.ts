// Core (global) migrations — tracked by the `migrations_version` variable.
// Anything under shared/schema.ts that is NOT owned by a component-schema
// manifest belongs here.
import "./core/001_component_cache";
import "./core/002_wizard_employment_status_mappings";
import "./core/002_create_ledger_table";
import "./core/003_rename_source_nid_to_external_id";
import "./core/004_add_clerk_auth_provider_type";
import "./core/006_ledger_statement_ymd";
import "./core/002_drop_replit_user_id";
import "./core/1004_create_options_comm_tags";
import "./core/1005_create_comm_tags";
import "./core/1006_comm_postal_body";
import "./core/1008_add_trust_benefit_sirius_id";
import "./core/1009_add_benefit_type_sirius_id";
import "./core/1010_add_worker_trust_elections_employer_id";
import "./core/1011_add_workers_data";
import "./core/1012_employer_sirius_id_varchar";
import "./core/1013_charge_plugin_account_name_states";
import "./core/1014_drop_charge_plugin_states";
import "./core/1015_create_plugin_configs";
import "./core/1016_backfill_charge_plugin_configs";
import "./core/1017_drop_charge_plugin_configs";
import "./core/1018_charge_subsidiary_plugin_id_unique";
import "./core/1021_charge_account_required";
import "./core/1022_drop_charge_subsidiary_plugin_id";
import "./core/1023_add_plugin_configs_sirius_id";
import "./core/1025_create_plugin_configs_dashboard";
import "./core/1026_create_plugin_configs_payment_gateway";
import "./core/1027_rename_ledger_payment_methods";
import "./core/1028_provider_generic_payment_methods";
import "./core/1029_rename_ledger_payment_type_variable";
import "./core/1030_rename_plugin_type_to_plugin_kind";
import "./core/1031_create_plugin_configs_event_notifier";
import "./core/1032_create_plugin_configs_cron";
import "./core/1033_backfill_cron_plugin_configs";
import "./core/1034_drop_cron_jobs";
import "./core/1035_plugin_configs_singleton_unique";
import "./core/1036_plugin_configs_singleton_per_type";
import "./core/1037_create_denorm";
import "./core/1038_worker_msh_denorm";
import "./core/1039_worker_wsh_denorm";
import "./core/1040_worker_employment_denorm";
import "./core/1043_ledger_payments_date_received_nullable";
import "./core/1044_create_ebs";
import "./core/1045_ebs_subject_and_purge";
import "./core/1047_create_snapshots";
import "./core/1048_delete_legacy_cleanup_cron_configs";
import "./core/1049_create_business_calendars";
import "./core/1050_add_employer_business_calendar";
import "./core/1051_dashboard_roles_array";
import "./core/1052_add_dispatch_is_primary";
import "./core/1053_create_help";
import "./core/1054_options_event_type_sirius_id_nullable";
import "./core/1055_files_file_system_id";
import "./core/1056_create_options_worker_ban_type";
import "./core/1057_create_options_note_type";
import "./core/1058_create_notes";
import "./core/1059_ledger_accounts_sirius_id";
import "./core/1060_ws_bundles_to_grants";
import "./core/1061_create_plugin_configs_quicksearch";
import "./core/1062_create_wc_cache";
import "./core/1063_backfill_wc_cache_phone_lookup";
import "./core/1064_backfill_wc_cache_address_verification";
import "./core/1065_create_wc_stats";
import "./core/1066_wc_stats_ymd";
import "./core/1067_create_ws_stats";
import "./core/1068_add_comm_send_key";
import "./core/1069_delete_web_usage_alert_scan_cron_config";
import "./core/1070_add_users_timezone";
import "./core/1071_create_entity_files";
import "./core/1072_rename_notes_to_entity_notes";
import "./core/1073_rename_entity_notes_entity_type_to_context_id";
import "./core/1074_rename_trust_provider_file_context";
import "./core/1075_create_options_file_type";
import "./core/1076_rename_note_type_entity_types_key";
import "./core/1077_create_entity_metadata";
import "./core/1078_rename_orphan_sweep_cron_ids";
import "./core/1079_seed_plugin_config_provenance";
import "./core/1080_drop_plugin_config_timestamps";
import "./core/1081_seed_wizard_mapping_provenance";
import "./core/1082_drop_wizard_mapping_timestamps";
import "./core/1083_retire_ledger_provenance_columns";
import "./core/1084_seed_snapshot_provenance";
import "./core/1085_drop_snapshot_author_columns";
import "./core/1086_seed_ws_client_provenance";
import "./core/1087_drop_ws_client_timestamps";
import "./core/1088_seed_contact_provenance";
import "./core/1089_drop_contact_timestamps";
import "./core/1090_retire_auth_identity_timestamps";
import "./core/1092_seed_dispatch_provenance";
import "./core/1093_drop_dispatch_created_at";
import "./core/1094_seed_users_roles_provenance";
import "./core/1095_drop_users_roles_timestamps";
import "./core/1096_seed_policy_history_provenance";
import "./core/1097_drop_policy_history_created_at";
import "./core/1098_seed_worker_status_history_provenance";
import "./core/1099_drop_worker_msh_created_at";
import "./core/1102_add_entity_metadata_rev";
import "./core/1103_remove_process_entity_metadata";
import "./core/1104_own_process_capture_provenance";
import "./core/1105_rename_entity_metadata_table_name_to_context_id";
import "./core/1106_restore_process_local_provenance";
import "./core/1107_allow_unknown_process_provenance";
import "./core/1108_restore_ledger_metadata";
import "./core/1109_unify_medium_message_fields";
import "./core/1110_create_letter_templates";
import "./core/1111_rename_payment_gateway_kind_to_wc_vendors";
import "./core/1112_delete_legacy_comm_service_configs";
import "./core/1113_retarget_twilio_lookup_usage_alerts";
import "./core/1114_wc_stats_configuration";
import "./core/1115_merge_wc_stats_on_configuration_delete";
import "./core/1116_rename_btu_cardcheck_vendor";
import "./core/1117_wc_cache_configuration";
import "./core/1118_add_ws_clients_data";
import "./core/1119_unify_job_runs";
import "./core/1120_oneoff_run_state";

// Per-component migrations — each registered via
// `registerComponentMigration(componentId, migration)`. Tracked by the
// `component_schema_state_<component-id>.migrationVersion` field. Add new
// per-component migration files under `scripts/migrate/components/<id>/`
// and import them here so they are loaded at startup.
//
import "./components/trust.benefits.eligibility.exemptions/001_create_exemptions";
import "./components/trust.benefits.eligibility.exemptions/002_require_benefit_and_plugins";
import "./components/sitespecific.bao/001_create_immediate_eligibility";
import "./components/sitespecific.bao/002_create_employer_rates";
import "./components/sitespecific.bao/003_create_rate_sources";
import "./components/sitespecific.bao/004_create_distance_cache";
import "./components/sitespecific.bao/005_create_cobra";
import "./components/sitespecific.bao/006_create_dp_rates";
import "./components/sitespecific.bao/007_create_premium_tables";
import "./components/sitespecific.bao/008_create_withholding_allocations";
import "./components/sitespecific.bao/009_create_notes_tags";
import "./components/sitespecific.bao/010_create_case_management";
import "./components/sitespecific.bao/011_create_disability_credit";
import "./components/sitespecific.bao/012_dc_case_workflow";
import "./components/sitespecific.bao/013_dc_grant_events";
import "./components/sitespecific.bao/014_dc_extensions_and_notes_retirement";
import "./components/sitespecific.bao/015_case_types_and_workflow_rules";
import "./components/sitespecific.bao/016_benefit_appeal_tables";
import "./components/sitespecific.bao/017_create_case_comms";
import "./components/sitespecific.bao/018_create_case_documents";
import "./components/sitespecific.bao/019_case_status_lapse";
import "./components/sitespecific.bao/1146_case_comm_notice_deadline";
import "./components/sitespecific.bao/1147_create_ee_contribution_rates";
import "./components/sitespecific.bao/1148_open_enrollment_windows";
import "./generated-components";
import "./components/dispatch/001_backfill_dispatch_eligibility_configs";
import "./components/dispatch/002_worker_dispatch_elig_denorm_denorm_id";
import "./components/dispatch/003_create_dispatch_job_employer_contacts";
import "./components/trust.benefits/001_backfill_trust_eligibility_configs";
import "./components/trust.benefits/002_create_trust_wmb_events";
import "./components/trust.benefits/003_create_worker_benefit_role_history_denorm";
import "./components/trust.elections/001_add_enrollment_type";
import "./components/trust.elections/002_create_open_enrollment_windows";
import "./components/trust.elections/003_policy_id_nullable";
import "./components/contract/001_create_contract_tables";
import "./components/bulk/001_drop_email_body_text";
import "./components/bulk/002_add_postal_body_html";
import "./components/bulk/003_move_postal_body_to_body_html";

// Baseline scripts — one-off, per-deployment scripts that bring a database
// into sync with the schema BEFORE the drift gate runs. Baseline scripts
// are imported and registered as core migrations using a high version number
// reserved for baselining (>= 1000). They are idempotent on re-run. See
// `replit.md` → "Baselining a deployment" for the full procedure.
//
import "./core/1121_configuration_revisions";
import "./core/1122_flood_configuration_identity";
import "./core/1123_user_session_version";
import "./core/1124_contact_email_identity";
import "./core/1125_user_email_identity";
import "./core/1126_worker_id_type_unique";
import "./core/1127_processes";
import "./core/1128_semaphores";
import "./core/1129_dashboard_refresh";
import "./core/1130_cardcheck_status_notifier";
// Renumbered work from a colliding migration lineage. Migration 1116 repairs
// its core prerequisites independently of optional component installation.
import "./core/1132_worker_hours_worker_id_idx";
import "./core/1134_retire_legacy_ban_cron_configs";
import "./core/1135_legal_payment_upload_link";
import "./core/1136_alternate_tax_id_type";
// BAO-branch core migrations, merged from bao-stg. BAO numbered some of these
// 1116–1134; they were moved to 1137–1152 because main already used those
// numbers. BAO databases already ran them under the old numbers and are
// stamped above them, so they skip them; 1228 replays main's 1121–1136 there.
import "./core/1137_add_trust_wmb_source_relation";
import "./core/1138_create_comm_interaction";
import "./core/1139_rename_member_status_scan_cron";
import "./core/1140_cleanup_resurrected_member_status_scan";
import "./core/1141_reapply_comm_interaction";
import "./core/1142_add_issue_reported_interaction_channel";
import "./core/1143_add_letter_interaction_channel";
import "./core/1144_add_provider_call_interaction_channel";
import "./core/1145_add_contact_position";
import "./core/1146_add_trust_benefit_color";
import "./core/1147_add_trust_benefit_color";
import "./core/1148_add_trust_benefit_show_on_worker_list";
import "./core/1149_wmb_scan_scope";
import "./core/1150_reapply_ebs";
import "./core/1151_delete_grievance_appeal_workflow_variable";
import "./core/1152_add_trust_benefit_provider";
import "./core/1186_ledger_ea_statement_ymd_index";
import "./core/1189_add_denorm_generation";
import "./core/1190_add_worker_benefit_role_history_wmb_indexes";
import "./core/1191_add_denorm_claim_lease";
import "./core/1192_worker_sirius_id_authority";
import "./core/1193_add_ledger_payment_attachment";
import "./core/1194_create_ledger_payment_attempts";
import "./core/1195_unify_ledger_payment_attachments";
import "./core/1196_add_payment_attempt_reservation_expiry";
import "./core/1197_repair_auth_identity_timestamps";
import "./core/1198_index_wmb_worker_queue";
import "./core/1199_worker_export_order_indexes";
import "./core/1200_generalize_online_payments";
import "./core/1201_restore_payment_attempt_immediate_fk";
import "./core/1202_create_employer_contact_payment_grants";
import "./core/1203_payment_type_direction";
import "./core/1204_adopt_template_assets";
import "./core/1205_index_wmb_dependent_results";
import "./core/1206_lock_ledger_identity";
import "./core/1207_normalize_trust_benefit_colors";
import "./core/1208_worker_sirius_id_varchar";
import "./core/1219_real_owner_public_images";
import "./core/1220_retire_call_comms";
import "./core/1221_employer_payment_own_permissions";
import "./core/1222_consolidate_online_payments";
import "./core/1223_contact_postal_street2";
import "./core/1224_edi_readiness_index";
import "./core/1225_denorm_spans";
import "./core/1226_reconcile_denorm_spans";
import "./core/1227_coverage_readiness_work";
import "./core/1228_bridge_bao_lineage";
import "./core/1229_postal_template_body_html";
import "./baseline/sirius-dev-20260518";
import "./baseline/sirius-dev-20260524";
import "./baseline/sirius-dev-20260704";

export {
  runMigrations,
  getMigrationStatus,
  getMigrations,
  registerComponentMigration,
  runComponentMigrations,
  getComponentMigrations,
  getAllComponentMigrations,
} from "../../server/services/boot/migration-runner";
