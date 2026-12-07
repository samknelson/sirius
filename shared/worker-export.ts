import { isSystemWorkerIdType } from "./worker-identity";

export const WORKER_EXPORT_GROUPS = ["identity", "contact", "employment", "membership", "benefits", "sensitive"] as const;
export type WorkerExportGroup = typeof WORKER_EXPORT_GROUPS[number];
export interface WorkerExportColumn { key: string; header: string }
export interface ExportIdType { id: string; name: string }
export interface WorkerExportSet {
  id: WorkerExportGroup;
  name: string;
  description: string;
  required?: boolean;
  defaultChecked: boolean;
  columns: WorkerExportColumn[];
}
const columns = (...headers: string[]): WorkerExportColumn[] => headers.map(header => ({ key: header, header }));

/** Type IDs, never configurable labels, address identifier cells. */
export function getWorkerExportSets(enabledComponents: readonly string[], idTypes: readonly ExportIdType[]): WorkerExportSet[] {
  const enabled = new Set(enabledComponents);
  return [
    {
      id: "identity", name: "Identity", required: true, defaultChecked: true,
      description: "Display and given/middle/family names, Sirius ID, work status, and all nonsensitive configured identifiers.",
      columns: [
        ...columns("Display Name", "First Name", "Middle Name", "Last Name", "Sirius ID", "Work Status"),
        ...idTypes.filter(type => !isSystemWorkerIdType(type.id)).map(type => ({ key: `identifier:${type.id}`, header: type.name })),
      ],
    },
    {
      id: "contact", name: "Contact", defaultChecked: true,
      description: "Mailing address and deliverability, email, phone, and email/text consent.",
      columns: columns("Street", "Address Line 2", "City", "State", "Postal Code", "Country",
        "Address Deliverability", "Email", "Email Opt-Out Status", "Phone Number", "Text Opt-Out Status"),
    },
    {
      id: "employment", name: "Employment", defaultChecked: true,
      description: "Employer(s) and job title.",
      columns: columns("Employer(s)", "Job Title"),
    },
    {
      id: "membership", name: "Membership", defaultChecked: true,
      description: "Member status" + (enabled.has("bargainingunits") ? ", bargaining unit" : "") +
        (enabled.has("cardcheck") ? ", and latest signed card date (pending/revoked excluded)." : "."),
      columns: columns(...(enabled.has("bargainingunits") ? ["Bargaining Unit"] : []), "Member Status",
        ...(enabled.has("cardcheck") ? ["Card Check Signature Date"] : [])),
    },
    {
      id: "benefits", name: "Benefits", defaultChecked: true,
      description: "Current benefits shown in the worker directory.",
      columns: enabled.has("trust.benefits") ? columns("Current Benefits") : [],
    },
    {
      id: "sensitive", name: "Sensitive identifiers", defaultChecked: false,
      description: "Full current SSNs and system historical/reported SSN and tax-ID values. Select only when necessary; store and share this file securely.",
      columns: [...columns("SSN"), ...idTypes.filter(type => isSystemWorkerIdType(type.id))
        .map(type => ({ key: `identifier:${type.id}`, header: type.name }))],
    },
  ].filter(set => set.columns.length > 0) as WorkerExportSet[];
}

export class WorkerExportGroupError extends Error {}

/** Explicit groups override legacy flags. Identity cannot be unchecked. */
export function resolveWorkerExportGroups(raw: unknown, available: WorkerExportSet[], legacyBenefits?: unknown): WorkerExportGroup[] {
  if (raw === undefined) {
    return available.filter(set => set.defaultChecked &&
      (set.id !== "benefits" || legacyBenefits === "true" || legacyBenefits === true)).map(set => set.id);
  }
  const values = typeof raw === "string" ? [raw] : raw;
  if (!Array.isArray(values) || !values.length || values.some(value =>
    typeof value !== "string" || !(WORKER_EXPORT_GROUPS as readonly string[]).includes(value))) {
    throw new WorkerExportGroupError("Invalid export groups. Supply named groups as repeated groups parameters.");
  }
  if (values.some(value => !available.some(set => set.id === value))) {
    throw new WorkerExportGroupError("An export group is not available with the currently enabled modules.");
  }
  const selected = new Set([...values, "identity"]);
  return available.filter(set => selected.has(set.id)).map(set => set.id);
}
