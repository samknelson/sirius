import { Link } from "wouter";
import { format } from "@/lib/date-format";
import { formatYmd, formatYmdMonth, isValidYmd } from "@shared/utils/date";
import { PersonalText } from "@/privacy/MaskMode";
import type { IdentityReviewUploaded, IdentityReviewWorkerSummary } from "../../../../shared/worker-identity-review";

export const REVIEW_ITEMS_KEY = "/api/worker-identity-review/items";
export const SSN_CHANGES_KEY = "/api/worker-identity-review/ssn-changes";

export function formatInstant(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : format(d, "MMM d, yyyy h:mm a");
}

export function formatDob(value: string | null | undefined): string {
  if (!value) return "—";
  return isValidYmd(value) ? formatYmd(value, "short") : value;
}

export function formatUploadMonth(value: string | null | undefined): string {
  if (!value) return "—";
  return formatYmdMonth(`${value}-01`);
}

export function Last4({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted-foreground">No SSN</span>;
  return <span>SSN ending <PersonalText kind="ssn">{value}</PersonalText></span>;
}

export function UploadedIdentity({ uploaded, testId }: { uploaded: IdentityReviewUploaded; testId?: string }) {
  return (
    <div className="space-y-0.5 text-sm" data-testid={testId}>
      <div className="font-medium">{uploaded.name ? <PersonalText>{uploaded.name}</PersonalText> : "No name"}</div>
      <div className="text-xs text-muted-foreground">
        <Last4 value={uploaded.ssnLast4} /> · DOB <PersonalText kind="dob">{formatDob(uploaded.dateOfBirth)}</PersonalText>
      </div>
    </div>
  );
}

export function WorkerIdentity({ worker, testId }: { worker: IdentityReviewWorkerSummary; testId?: string }) {
  return (
    <div className="space-y-0.5 text-sm" data-testid={testId}>
      <Link href={`/workers/${worker.id}`} className="font-medium text-primary hover:underline">
        {worker.name ? <PersonalText>{worker.name}</PersonalText> : "Unnamed worker"}
      </Link>
      <div className="text-xs text-muted-foreground">
        Sirius ID {worker.siriusId ? <PersonalText kind="identifier">{worker.siriusId}</PersonalText> : "none"} · <Last4 value={worker.ssnLast4} /> · DOB <PersonalText kind="dob">{formatDob(worker.birthDate)}</PersonalText>
      </div>
    </div>
  );
}
