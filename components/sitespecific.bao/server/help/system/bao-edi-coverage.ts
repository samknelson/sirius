import type { SystemHelpEntry } from "../../../../../server/help/system";

/** Extend the existing shared wizard guide without changing its ID or paths. */
export function withBaoEdiCoverageGuidance(entries: readonly SystemHelpEntry[]): SystemHelpEntry[] {
  return entries.map(entry => entry.id === "system:edi-wizard-terminations" ? {
    ...entry,
    details: `${entry.details ?? ""}
      <p><strong>BAO coverage sources</strong>: while BAO is enabled, employer
      Sirius IDs <strong>COBRA</strong> and <strong>13226164</strong> identify
      COBRA coverage for membership EDI. Names and database row IDs do not.
      Disabling or removing BAO removes this classification rule; it does not
      delete stored coverage. This guidance does not apply to other wizard types.</p>`,
  } : entry);
}
