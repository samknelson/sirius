import { Badge } from "@/components/ui/badge";
import type { Poll } from "../api";

const variant = { ok: "default", error: "destructive", warning: "destructive", notice: "secondary", pending: "outline" } as const;

export function PollStatusBadge({ status }: { status: Poll["status"] }) {
  return <Badge variant={variant[status]}>{status}</Badge>;
}

/** The server's wall clock exactly as stored; never parsed, so never shifted. */
export const pollTime = (timestamp: string) => timestamp.slice(0, 19);

export function PollData({ data }: { data: unknown }) {
  if (data === undefined || data === null) return null;
  return (
    <details>
      <summary className="cursor-pointer text-muted-foreground">Data</summary>
      <pre className="mt-1 max-h-96 overflow-auto rounded-md border bg-muted p-3 text-xs whitespace-pre-wrap break-all">
        {JSON.stringify(data, null, 2)}
      </pre>
    </details>
  );
}
