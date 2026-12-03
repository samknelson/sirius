import type { ReactNode } from "react";
import { Link } from "wouter";

export const workerHref = (id: string) => `/workers/${encodeURIComponent(id)}`;
export const coverageRecordHref = (workerId: string, recordId: string) =>
  `${workerHref(workerId)}/benefits/history?coverageRecord=${encodeURIComponent(recordId)}`;

/** Saved identities only; a label alone is never enough to construct a destination. */
export function CoverageEntityLink({ href, children }: { href?: string | null; children: ReactNode }) {
  return href
    ? <Link href={href} className="rounded-sm text-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{children}</Link>
    : <>{children || "Not recorded"}</>;
}
