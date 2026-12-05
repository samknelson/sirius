import { Stat } from "@/components/wizards/framework/feed/FeedResults";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";

export default function CardcheckImportResults({ results: r }: {
  results: { cardchecksCreated?: number; skippedDuplicate?: number; notFoundBpsIds?: string[] };
}) {
  if (r.cardchecksCreated === undefined && r.skippedDuplicate === undefined && !r.notFoundBpsIds?.length) return null;
  return <div className="space-y-3"><div className="grid grid-cols-2 md:grid-cols-3 gap-4">
    {r.cardchecksCreated !== undefined && <Stat label="Card Checks Created" value={r.cardchecksCreated} tone="success" />}
    {r.skippedDuplicate !== undefined && <Stat label="Skipped (duplicate)" value={r.skippedDuplicate} />}
    {r.notFoundBpsIds && <Stat label="Not Found" value={r.notFoundBpsIds.length} />}
  </div>{!!r.notFoundBpsIds?.length && <Alert><AlertCircle className="h-4 w-4" /><AlertTitle>Workers not found</AlertTitle>
    <AlertDescription className="font-mono text-xs break-words">{r.notFoundBpsIds.join(", ")}</AlertDescription>
  </Alert>}</div>;
}
