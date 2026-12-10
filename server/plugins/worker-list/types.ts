import type { BasePluginMetadata } from "../_core/types";
import type { JsonSchema } from "@shared/json-schema-form";

/**
 * A worker-list plugin configures one aspect of the /workers list surface.
 * Each plugin is a singleton: its one `plugin_configs` row IS the setting
 * (seeded at boot, edited via the settings page, never duplicated/deleted).
 */
export interface WorkerListPlugin {
  metadata: BasePluginMetadata;
  /** JSON Schema for the plugin's settings (rendered by SchemaForm). */
  configSchema: JsonSchema;
  defaultSettings?: Record<string, unknown>;
}
