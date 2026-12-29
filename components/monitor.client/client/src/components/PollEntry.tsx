import { Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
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
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="View poll details" title="View poll details">
          <Eye size={16} />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl grid-cols-1" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Poll details</DialogTitle></DialogHeader>
        <pre tabIndex={0} className="max-h-[70vh] overflow-auto rounded-md border bg-muted p-3 text-xs whitespace-pre-wrap break-all">
          {JSON.stringify(data, null, 2)}
        </pre>
      </DialogContent>
    </Dialog>
  );
}
