import type { Help } from "@shared/schema";
import type { HelpAudience, HelpPathMatchMode } from "@shared/help";
import { sanitizeHtml } from "@shared/utils/html";
import { alterHooks } from "@shared/alter";
import { helpPatternMatches } from "../path-match";
import { oneoffHelp } from "./oneoff";
import { adminUserPermissionsHelp } from "./admin-user-permissions";
import { emailMessageDefaultsHelp, postalMessageDefaultsHelp } from "./message-defaults";
import { workerCommsComplianceHelp } from "./worker-comms-compliance";
import { workerPaymentChooserHelp, onlineCheckoutHelp, onlinePaymentReceiptHelp, adminTestPaymentHelp, adminAssistedWorkerPaymentHelp } from "./online-checkout";
import { workerPaymentMethodsHelp } from "./worker-payment-methods";
import { financeUploadHelp } from "./finance-uploads";
import { messagingConfigurationHelp } from "./messaging-configuration";
import { workerRecordHelp } from "./worker-records";
import { organizationRecordHelp } from "./organization-records";
import { conditionalDomainHelp } from "./conditional-domains";
import { importsPensionReportsHelp } from "./imports-pension-reports";
import { administrationHelp } from "./administration";
import { integrationsAppearanceHelp } from "./integrations-appearance";
import { additionalPluginKindHelp } from "./additional-plugin-kinds";
import { reportTypeHelp } from "./report-types";
import { maskModeHelp } from "./mask-mode";
import { denormStatusHelp, denormRelationshipsHelp } from "./denorm";
import { postalAddressLinesHelp } from "./postal-address-lines";

/**
 * A "system" help entry ships as source code and is always present,
 * with no database row. IDs must be stable and prefixed with
 * `system:` so routes can recognize and protect them from mutation.
 * `paths` uses the same SQL-LIKE `%` wildcard semantics as DB entries.
 */
export interface SystemHelpEntry {
  id: `system:${string}`;
  paths: string[];
  /**
   * Path matching mode for this built-in entry.
   * - `"segment"`: `%` matches one non-empty path segment (`[^/]+`), never crossing `/`.
   * - `"like"`: legacy SQL-LIKE `%` matching (`.*`, may cross `/`).
   */
  matchMode?: HelpPathMatchMode;
  /**
   * Verified effective-user audiences that may see this guide.
   * Defaults to `["general"]` when omitted.
   */
  audiences?: HelpAudience[];
  /**
   * Restrict this guide to authorized wizards of the listed persisted wizard type(s).
   */
  wizardTypes?: string[];
  /**
   * Explicit fallback guide for authorized wizards whose type has no dedicated guide.
   */
  wizardFallback?: boolean;
  summary: string;
  details?: string | null;
}

/** Shape returned to clients: a Help row plus source and resolution metadata. */
export type HelpWithSource = Help & {
  source: "system" | "config";
  matchMode?: HelpPathMatchMode;
  audiences?: HelpAudience[];
  wizardTypes?: string[];
  wizardFallback?: boolean;
};

export const systemHelpEntriesHook = alterHooks.declareSync<SystemHelpEntry[], Record<string, never>>({
  id: "system-help.entries",
  description: "Contribute built-in page guidance",
  semantics: "All readers use the same enabled-component entries, with unique stable IDs and the existing rich-document sanitizer. Local authored help is independent.",
});

const entries: SystemHelpEntry[] = [
  postalAddressLinesHelp,
  maskModeHelp,
  workerPaymentChooserHelp,
  onlineCheckoutHelp,
  onlinePaymentReceiptHelp,
  adminTestPaymentHelp,
  adminAssistedWorkerPaymentHelp,
  workerPaymentMethodsHelp,
  workerCommsComplianceHelp,
  adminUserPermissionsHelp,
  emailMessageDefaultsHelp,
  postalMessageDefaultsHelp,
  ...financeUploadHelp,
  ...messagingConfigurationHelp,
  ...workerRecordHelp,
  ...organizationRecordHelp,
  ...conditionalDomainHelp,
  ...importsPensionReportsHelp,
  ...administrationHelp,
  ...integrationsAppearanceHelp,
  ...additionalPluginKindHelp,
  ...reportTypeHelp,
  oneoffHelp,
  denormStatusHelp,
  denormRelationshipsHelp,
];

// Cache only sanitization, not the offered registry: component availability is
// re-evaluated on every read. Comparing raw text also handles an updated entry.
const sanitizedDetails = new WeakMap<SystemHelpEntry, { raw: string; clean: string }>();

function toHelp(entry: SystemHelpEntry): HelpWithSource {
  const rawDetails = entry.details;
  let details: string | null = null;
  if (typeof rawDetails === "string") {
    const cached = sanitizedDetails.get(entry);
    details = cached?.raw === rawDetails ? cached.clean : sanitizeHtml(rawDetails, "rich-document");
    if (cached?.raw !== rawDetails) sanitizedDetails.set(entry, { raw: rawDetails, clean: details });
  }
  return {
    id: entry.id,
    paths: entry.paths,
    summary: entry.summary,
    details,
    data: null,
    source: "system",
    matchMode: entry.matchMode ?? "segment",
    audiences: entry.audiences && entry.audiences.length > 0 ? [...entry.audiences] : ["general"],
    ...(entry.wizardTypes && entry.wizardTypes.length > 0
      ? { wizardTypes: [...entry.wizardTypes] }
      : {}),
    ...(entry.wizardFallback ? { wizardFallback: true } : {}),
  };
}

function getRegistry(): Map<string, HelpWithSource> {
  const registry = new Map<string, HelpWithSource>();
  const contributedEntries = alterHooks.isClosed()
    ? alterHooks.runSync(systemHelpEntriesHook, [...entries], {})
    : [...entries];
  for (const entry of contributedEntries) {
    if (!entry.id.startsWith("system:")) {
      throw new Error(`System help entry id must start with "system:": ${entry.id}`);
    }
    if (registry.has(entry.id)) {
      throw new Error(`Duplicate system help entry id: ${entry.id}`);
    }
    registry.set(entry.id, toHelp(entry));
  }
  return registry;
}

export function isSystemHelpId(id: string): boolean {
  return id.startsWith("system:");
}

export function getSystemHelp(id: string): HelpWithSource | undefined {
  return getRegistry().get(id);
}

export function getAllSystemHelps(): HelpWithSource[] {
  return [...getRegistry().values()].sort((a, b) => a.summary.localeCompare(b.summary));
}

export function findSystemHelpsForPath(path: string): HelpWithSource[] {
  return getAllSystemHelps().filter((help) =>
    help.paths.some((pattern) => helpPatternMatches(pattern, path, help.matchMode ?? "segment"))
  );
}
