import { z } from "zod";
import { COMM_STATUSES } from "./commStatus";
import { isCalendarYmd } from "./utils/date";

export const WORKER_COMMS_COMPONENT = "worker.comms_compliance";
export interface WorkerCommsPopulationExtensions {}
export interface WorkerCommsReportExtensions {}
export interface WorkerCommsOptionsExtensions {}
export const compliancePopulationSchema = z.object({
  nameIdSearch: z.string().max(200).default(""),
  contactSearch: z.string().max(200).default(""),
  memberStatusIds: z.array(z.string().min(1)).max(200).default([]),
  employerId: z.string().default(""),
  employerTypeId: z.string().default(""),
  bargainingUnitId: z.string().default(""),
  representativeId: z.string().default(""),
  jobTitle: z.string().max(200).default(""),
  hasMultipleEmployers: z.boolean().default(false),
  contactStatus: z.enum(["all", "has_email", "missing_email", "has_phone", "missing_phone", "has_address", "missing_address", "complete", "incomplete"]).default("all"),
// Unknown extension data is retained, never interpreted as a host SQL filter.
}).passthrough();
const optionalDay = z.string().refine(v => !v || isCalendarYmd(v), "Use a valid YYYY-MM-DD date").default("");
export const workerCommsDefinitionSchema = z.object({
  name: z.string().trim().min(1).max(150),
  population: compliancePopulationSchema,
  commTagId: z.string().min(1),
  statuses: z.array(z.enum(COMM_STATUSES)).min(1).max(COMM_STATUSES.length),
  medium: z.enum(["", "email", "sms", "postal", "inapp"]).default(""),
  sentFrom: optionalDay,
  sentThrough: optionalDay,
}).strict().refine(v => !v.sentFrom || !v.sentThrough || v.sentFrom <= v.sentThrough, {
  message: "Sent through must be on or after sent from", path: ["sentThrough"],
});
export type WorkerCommsDefinitionInput = z.input<typeof workerCommsDefinitionSchema>;
export type WorkerCommsDefinition = Omit<z.infer<typeof workerCommsDefinitionSchema>, "population"> & {
  id: string;
  population: z.infer<typeof compliancePopulationSchema> & WorkerCommsPopulationExtensions;
};
export const complianceViewSchema = z.enum(["all", "with", "without"]);
export type ComplianceView = z.infer<typeof complianceViewSchema>;
export interface WorkerCommsRow {
  workerId: string;
  contactId: string;
  siriusId: string | null;
  name: string;
  commId: string | null;
  status: string | null;
  medium: string | null;
  sent: string | null;
}
export interface WorkerCommsCounts { population: number; with: number; without: number }
export interface WorkerCommsReport extends WorkerCommsReportExtensions {
  definition: WorkerCommsDefinition;
  counts: WorkerCommsCounts;
  rows: WorkerCommsRow[];
  total: number;
  page: number;
  pageSize: number;
  referenceMonth?: string;
  /** Retained wire alias for the host's reference clock, not a coverage rule. */
  benefitMonth: string;
}
export interface WorkerCommsOptions extends WorkerCommsOptionsExtensions {
  tags: { id: string; name: string }[];
  memberStatuses: { id: string; name: string }[];
  employers: { id: string; name: string }[];
  employerTypes: { id: string; name: string }[];
  bargainingUnits: { id: string; name: string }[];
  representatives: { id: string; name: string }[];
  bargainingUnitsEnabled: boolean;
  politicalEnabled: boolean;
  canManage: boolean;
  canBulk: boolean;
}
