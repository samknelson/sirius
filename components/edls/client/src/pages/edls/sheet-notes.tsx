import EntityNotesPanel from "@/components/entity-notes/EntityNotesPanel";
import { useAccessCheck } from "@/hooks/use-access-check";
import { EdlsSheetLayout, useEdlsSheetLayout } from "../../components/layouts/EdlsSheetLayout";

function SheetNotesContent() {
  const { sheet } = useEdlsSheetLayout();
  const { canAccess } = useAccessCheck("edls.sheet.manage", sheet.id);
  return <EntityNotesPanel contextId="edls_sheet" entityId={sheet.id} canManage={canAccess} description="Notes on this EDLS sheet." />;
}

export default function SheetNotesPage() {
  return <EdlsSheetLayout activeTab="notes"><SheetNotesContent /></EdlsSheetLayout>;
}
