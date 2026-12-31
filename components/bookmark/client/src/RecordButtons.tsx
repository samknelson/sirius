import { BookmarkButton } from "./components/ui/bookmark-button";

/** For any record page that offers the generic "record.header.badges" slot. */
export function RecordButton(props: { entityType: string; entityId: string; entityName?: string }) {
  return <BookmarkButton {...props} />;
}
export function WorkerButton({ workerId, entityName }: { workerId: string; entityName?: string }) {
  return <BookmarkButton entityType="worker" entityId={workerId} entityName={entityName} />;
}
export function EmployerButton({ employerId, entityName }: { employerId: string; entityName?: string }) {
  return <BookmarkButton entityType="employer" entityId={employerId} entityName={entityName} />;
}
export function CompanyButton({ companyId, entityName }: { companyId: string; entityName?: string }) {
  return <BookmarkButton entityType="company" entityId={companyId} entityName={entityName} />;
}
