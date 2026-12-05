import type { ComplianceScope } from "@shared/employer-compliance";

export interface EmployerComplianceMessageProps {
  selectedEmployerIds: Set<string>;
  reportScope?: ComplianceScope;
  onCompleted: () => void;
}
