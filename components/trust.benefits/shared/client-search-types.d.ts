import type { BasePluginSearchParams } from "../../../client/src/plugins/_core/manifest";

declare module "../../../client/src/plugins/_core/manifest" {
  interface PluginSearchParamsByKind {
    "trust-eligibility": BasePluginSearchParams & {
      policy?: string | null;
      benefit?: string | null;
      appliesTo?: string | null;
    };
  }
}
