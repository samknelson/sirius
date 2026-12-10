import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { SystemLogsLayout } from "@/components/layouts/SystemLogsLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useVariableValue, useSetVariable } from "@/lib/use-variable";
import { getApiErrorMessage } from "@/lib/queryClient";
import {
  LOG_RETENTION_VARIABLE, logRetentionKey, logRetentionPolicySchema, mergeLogRetentionCounts,
  type LogRetentionCount, type LogRetentionPolicy,
} from "@shared/log-retention";

type Draft = Record<string, { mode: "always" | "days"; days: string }>;
export default function LogRetentionPage() {
  usePageTitle("System Logs");
  const policyQuery = useVariableValue(LOG_RETENTION_VARIABLE, { staleTime: 0 });
  const countsQuery = useQuery<LogRetentionCount[]>({
    queryKey: ["/api/logs/retention-counts"],
    staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  // Edits are independent of counts and query refreshes; never reseed on a
  // background response. Only a successful save clears the submitted draft.
  const [draft, setDraft] = useState<Draft>({});
  const [feedback, setFeedback] = useState("");
  const save = useSetVariable(LOG_RETENTION_VARIABLE);
  const parsed = logRetentionPolicySchema.safeParse(policyQuery.data === null ? { rules: [] } : policyQuery.data);
  const policy: LogRetentionPolicy = parsed.success ? parsed.data : { rules: [] };
  const visiblePolicy = { rules: [...policy.rules] };
  for (const key of Object.keys(draft)) {
    if (!visiblePolicy.rules.some(rule => logRetentionKey(rule) === key)) {
      const [module, operation] = JSON.parse(key) as [string | null, string | null];
      visiblePolicy.rules.push({ module, operation, retentionDays: null });
    }
  }
  const rows = mergeLogRetentionCounts(countsQuery.data ?? [], visiblePolicy);
  const ready = !policyQuery.isLoading && !policyQuery.isError && parsed.success && !countsQuery.isLoading && !countsQuery.isError;
  const valueFor = (row: typeof rows[number]) => draft[logRetentionKey(row)] ?? {
    mode: row.retentionDays === null ? "always" as const : "days" as const,
    days: row.retentionDays === null ? "" : String(row.retentionDays),
  };
  const invalid = rows.some(row => {
    const value = valueFor(row);
    return value.mode === "days" && (!/^[1-9]\d*$/.test(value.days) || Number(value.days) > 3650);
  });
  const edit = (key: string, value: Draft[string]) => {
    setDraft(previous => ({ ...previous, [key]: value }));
    setFeedback("");
  };
  async function savePolicy() {
    const submitted = logRetentionPolicySchema.parse({ rules: rows.map(row => ({
      module: row.module, operation: row.operation,
      retentionDays: valueFor(row).mode === "always" ? null : Number(valueFor(row).days),
    })) });
    try {
      await save.mutateAsync(submitted);
      // Wait for the canonical policy before removing local inputs.
      const refreshed = await policyQuery.refetch();
      if (refreshed.isError) {
        setFeedback("Retention saved, but reloading failed. Your edits remain visible; retry loading the policy.");
        return;
      }
      setDraft({});
      setFeedback("Retention saved. Entries will only be deleted on a future live sweep.");
    } catch (error) {
      setFeedback(getApiErrorMessage(error, "Failed to save retention. Your edits are still here."));
    }
  }
  return <div className="container mx-auto py-8">
    <SystemLogsLayout activeTab="retention">
      <Card>
        <CardHeader>
          <CardTitle>System Logs Retention</CardTitle>
          <CardDescription>Entry counts and retention for each exact module/type and operation/action combination.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p>New and unconfigured combinations default to <strong>Keep always</strong>. Unspecified means a missing value, not all values. Empty strings are separate categories.</p>
          <p className="text-sm text-destructive" role="note">
            Shorter retention permits irreversible deletion during a future live Data Retention Sweep.
            Saving does not delete entries. The shared sweep normally runs daily at 3 AM system time unless its schedule was changed or disabled.
            Test mode reports a bounded batch without deleting. Cron run history is managed separately.
          </p>
          <Button variant="outline" onClick={() => { void countsQuery.refetch(); }} disabled={countsQuery.isFetching || save.isPending}
            data-testid="button-refresh-counts">Refresh counts</Button>
          {(policyQuery.isLoading || countsQuery.isLoading) && <p role="status">Loading retention…</p>}
          {policyQuery.isError && <p role="alert">Could not load retention. <Button variant="link" onClick={() => { void policyQuery.refetch(); }}>Retry policy</Button></p>}
          {countsQuery.isError && <p role="alert">Could not load counts. Use Refresh counts to retry; your edits are preserved.</p>}
          {!policyQuery.isLoading && !policyQuery.isError && !parsed.success && <p role="alert">
            The saved retention policy is invalid. Cleanup refuses to run. An administrator must correct the log_entry_retention variable in Options before editing here.
          </p>}
          {ready && <div className="border rounded-md overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>Module / type</TableHead><TableHead>Operation / action</TableHead><TableHead>Entries</TableHead><TableHead>Retention</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.length === 0 && <TableRow><TableCell colSpan={4}>No log combinations or saved policies. New combinations will be kept always.</TableCell></TableRow>}
              {rows.map((row, index) => {
                const key = logRetentionKey(row), value = valueFor(row);
                const category = (name: string | null) => name === null ? "Unspecified" : name === "" ? 'Empty string ("")' : name;
                return <TableRow key={key}>
                  <TableCell>{category(row.module)}</TableCell><TableCell>{category(row.operation)}</TableCell>
                  <TableCell>{row.count.toLocaleString()}</TableCell>
                  <TableCell><div className="flex flex-wrap items-center gap-2">
                    <Select value={value.mode} disabled={save.isPending} onValueChange={mode => edit(key, { ...value, mode: mode as "always" | "days" })}>
                      <SelectTrigger className="w-40" aria-label={`Retention for ${category(row.module)} / ${category(row.operation)}`} data-testid={`select-retention-${index}`}><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="always">Keep always</SelectItem><SelectItem value="days">Keep for days</SelectItem></SelectContent>
                    </Select>
                    {value.mode === "days" && <Input className="w-28" type="number" min={1} max={3650} step={1} value={value.days} disabled={save.isPending}
                      aria-label={`Retention days for ${category(row.module)} / ${category(row.operation)}`} data-testid={`input-retention-days-${index}`}
                      onChange={event => edit(key, { ...value, days: event.target.value })} />}
                  </div></TableCell>
                </TableRow>;
              })}
            </TableBody>
          </Table></div>}
          {invalid && <p role="alert">Enter a positive whole number of days from 1 to 3650.</p>}
          <Button onClick={() => { void savePolicy(); }} disabled={!ready || invalid || !Object.keys(draft).length || save.isPending}
            data-testid="button-save-retention">{save.isPending ? "Saving…" : "Save retention"}</Button>
          {feedback && <p role={save.isError ? "alert" : "status"}>{feedback}</p>}
        </CardContent>
      </Card>
    </SystemLogsLayout>
  </div>;
}
