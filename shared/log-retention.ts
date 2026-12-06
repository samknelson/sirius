import { z } from "zod";

export const LOG_RETENTION_VARIABLE = "log_entry_retention";
export const LOG_RETENTION_BATCH_SIZE = 500;
export const logRetentionRuleSchema = z.object({
  module: z.string().max(100).nullable(),
  operation: z.string().max(100).nullable(),
  // null explicitly means Keep always; null names are exact unspecified categories.
  retentionDays: z.number().int().min(1).max(3650).nullable(),
}).strict();
export type LogRetentionRule = z.infer<typeof logRetentionRuleSchema>;
export function logRetentionKey(pair: Pick<LogRetentionRule, "module" | "operation">): string {
  return JSON.stringify([pair.module, pair.operation]);
}
export const logRetentionPolicySchema = z.object({
  rules: z.array(logRetentionRuleSchema),
}).strict().superRefine(({ rules }, ctx) => {
  const seen = new Set<string>();
  rules.forEach((rule, index) => {
    const key = logRetentionKey(rule);
    if (seen.has(key)) ctx.addIssue({
      code: z.ZodIssueCode.custom, path: ["rules", index], message: "Duplicate module/operation combination",
    });
    seen.add(key);
  });
});
export type LogRetentionPolicy = z.infer<typeof logRetentionPolicySchema>;
export interface LogRetentionCount {
  module: string | null;
  operation: string | null;
  count: number;
}
export function mergeLogRetentionCounts(counts: LogRetentionCount[], policy: LogRetentionPolicy) {
  const rows = new Map(counts.map(row => [logRetentionKey(row), { ...row, retentionDays: null as number | null }]));
  for (const rule of policy.rules) {
    const key = logRetentionKey(rule);
    rows.set(key, { ...rule, count: rows.get(key)?.count ?? 0 });
  }
  return [...rows.values()].sort((a, b) => logRetentionKey(a).localeCompare(logRetentionKey(b)));
}
