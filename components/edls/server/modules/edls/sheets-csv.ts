import { stringify } from "csv-stringify/sync";
import type { EdlsSheetWithRelations } from "../../storage/edls/sheets";

export const sheetStatusLabels: Record<string, string> = {
  draft: "Draft",
  request: "Requested",
  lock: "Scheduled",
  reserved: "Reserved",
  trash: "Trash",
};

export const sheetCsvHeader = [
  "Status",
  "Job Number",
  "Date",
  "Department",
  "Event",
  "Show Status",
  "Facility",
  "Supervisor",
  "Assignee",
  "Workers Assigned",
  "Workers Requested",
];

function formatUserName(
  user?: { firstName: string | null; lastName: string | null; email: string },
): string {
  if (!user) return "";
  if (user.firstName || user.lastName) {
    return [user.firstName, user.lastName].filter(Boolean).join(" ");
  }
  return user.email;
}

/** Quote CSV syntax (including embedded CR/LF) and neutralize spreadsheet formula prefixes. */
export function sheetCsvLine(values: unknown[]): string {
  return stringify([values.map(value => {
    const text = value == null ? "" : String(value);
    return /^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text) ? `'${text}` : text;
  })], { record_delimiter: "\r\n", quoted_match: /[\r\n]/ });
}

export function sheetCsvRow(row: EdlsSheetWithRelations): string {
  return sheetCsvLine([
    sheetStatusLabels[row.status] ?? row.status,
    row.title,
    row.ymd,
    row.department?.name ?? "",
    row.jobGroup?.name ?? "",
    row.showStatus?.name ?? "",
    row.facility?.name ?? "",
    formatUserName(row.supervisorUser),
    formatUserName(row.assigneeUser),
    row.assignedCount ?? 0,
    row.workerCount,
  ]);
}
