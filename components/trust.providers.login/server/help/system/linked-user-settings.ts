import type { SystemHelpEntry } from "../../../../../server/help/system";

/** Keep the shared guide's identity; only this owner offers provider settings. */
export function withProviderUserSettingsHelp(entries: readonly SystemHelpEntry[]): SystemHelpEntry[] {
  return entries.map(entry => entry.id === "system:linked-user-settings" ? {
    ...entry,
    paths: [
      ...entry.paths.slice(0, 1),
      "/config/trust/providers/user-settings",
      ...entry.paths.slice(1),
    ],
    details: entry.details
      ?.replace("employer or worker user defaults", "employer, provider, or worker user defaults")
      .replace("Worker and employer roles serve different scopes.", "Worker, employer, and provider roles serve different scopes."),
  } : entry);
}
