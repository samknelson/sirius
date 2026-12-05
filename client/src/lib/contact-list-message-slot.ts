import type { ComplianceView } from "@shared/worker-comms-compliance";

/** The host owns selection and report authority; contributions own their action. */
export interface ContactListMessageActionProps {
  reportSelection?: { definitionId: string; view: ComplianceView };
  selectedContactIds: string[];
  totalMatching: number;
  visibleSelectedCount: number;
  onSelectAllMatching: () => void;
  isSelectingAllMatching?: boolean;
  selectAllMatchingDisabled?: boolean;
  sourceLabel: string;
  testIdPrefix?: string;
}
