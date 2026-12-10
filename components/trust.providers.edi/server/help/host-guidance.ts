import type { SystemHelpEntry } from "../../../../server/help/system";

const coverageSourceGuidance = `<p>For EDI, compare the same configuration and observation time. <strong>Coverage sources</strong> checks the entire worker population, including workers with no status row, and also requires <strong>Trust WMB Terminate Events</strong> when endings are enabled. Its saved failure is historical, not a live maintenance count. A pending or requeued WMB scan can make its previous summary unavailable; when the scan finishes, changed termination evidence or an affected inferred ending can queue span work. Finish pending and processing scans first, then let <strong>Trust WMB Terminate Events</strong> and <strong>Worker benefit coverage spans</strong> become current before explicitly checking again. Backfill is needed for missing initial records, not simply because an earlier check found stale records. Do not use <strong>Clear all records</strong> to refresh counts.</p>`;

export function addEdiDenormGuidance(entry: SystemHelpEntry): SystemHelpEntry {
  return entry.id === "system:denorm-status" ? {
    ...entry, details: entry.details?.replace("<!-- denorm-source-guidance -->", coverageSourceGuidance),
  } : entry;
}
