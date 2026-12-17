import { z } from "zod";
import { JOB_RUN_STATUSES, type JobRunStatus } from "./schema";

export { JOB_RUN_STATUSES, type JobRunStatus };

export const JOB_RUN_TERMINAL_STATUSES = [
  "success",
  "error",
  "cancelled",
  "skipped",
  "interrupted",
] as const;
export type JobRunTerminalStatus = (typeof JOB_RUN_TERMINAL_STATUSES)[number];

export const jobRunHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(JOB_RUN_TERMINAL_STATUSES).optional(),
  kind: z.string().trim().min(1).max(120).optional(),
  pluginKind: z.string().trim().min(1).max(120).optional(),
  pluginId: z.string().trim().min(1).max(120).optional(),
  configurationId: z.string().trim().min(1).max(128).optional(),
});

export type JobRunHistoryQuery = z.infer<typeof jobRunHistoryQuerySchema>;

export interface JobRunScopeFilters {
  kind?: string;
  pluginKind?: string;
  pluginId?: string;
  configurationId?: string;
}

export interface JobRunView {
  id: string;
  processId: string | null;
  processName: string | null;
  kind: string;
  title: string;
  entityType: string | null;
  entityId: string | null;
  configurationId: string | null;
  pluginKind: string | null;
  pluginId: string | null;
  operation: string | null;
  mode: string;
  status: JobRunStatus;
  output: string | null;
  error: string | null;
  statusNote: string | null;
  totalCount: number | null;
  completeCount: number;
  errorCount: number;
  percentComplete: number | null;
  cancelRequested: boolean;
  triggeredBy: string | null;
  userFirstName?: string | null;
  userLastName?: string | null;
  userEmail?: string | null;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface JobRunHistoryPage {
  entries: JobRunView[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface JobRunListResponse {
  running: JobRunView[];
  history: JobRunHistoryPage;
}

export function computeJobRunPercent(
  completeCount: number,
  totalCount: number | null,
  status: JobRunStatus,
): number | null {
  if (status === "success") return 100;
  if (totalCount === null || totalCount <= 0) return null;
  const pct = Math.round((Math.max(0, completeCount) / totalCount) * 100);
  return Math.max(0, Math.min(100, pct));
}
