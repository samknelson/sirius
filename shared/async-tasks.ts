import { z } from "zod";
import { ASYNC_TASK_STATUSES, type AsyncTaskStatus } from "./schema/system/async-tasks-schema";

export { ASYNC_TASK_STATUSES, type AsyncTaskStatus };

export const ASYNC_TASK_TERMINAL_STATUSES = ["complete", "error", "canceled"] as const;
export type AsyncTaskTerminalStatus = (typeof ASYNC_TASK_TERMINAL_STATUSES)[number];

export const asyncTaskHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(ASYNC_TASK_TERMINAL_STATUSES).optional(),
  kind: z.string().trim().min(1).max(120).optional(),
});

export type AsyncTaskHistoryQuery = z.infer<typeof asyncTaskHistoryQuerySchema>;

export interface AsyncTaskView {
  id: string;
  processId: string | null;
  processName: string | null;
  kind: string;
  title: string;
  entityType: string | null;
  entityId: string | null;
  createdByUserId: string | null;
  totalCount: number | null;
  completeCount: number;
  errorCount: number;
  percentComplete: number | null;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  statusNote: string | null;
  status: AsyncTaskStatus;
  cancelRequested: boolean;
}

export interface AsyncTaskHistoryPage {
  entries: AsyncTaskView[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AsyncTaskListResponse {
  running: AsyncTaskView[];
  history: AsyncTaskHistoryPage;
}

export function computeAsyncTaskPercent(
  completeCount: number,
  totalCount: number | null,
  status: AsyncTaskStatus,
): number | null {
  if (status === "complete") return 100;
  if (totalCount === null || totalCount <= 0) return null;
  const pct = Math.round((Math.max(0, completeCount) / totalCount) * 100);
  return Math.max(0, Math.min(100, pct));
}
