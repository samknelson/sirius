import { EnrollmentAction, type WorkerEnrollmentActionsProps } from "../../../trust.elections/client/src/components/trust/EnrollmentLaunchers";

export default function OpenEnrollmentAction({ workerId }: WorkerEnrollmentActionsProps) {
  return <EnrollmentAction workerId={workerId}
    type="open_enrollment_enrollment" endpoint="open-enrollment-eligibility"
    label="Open Enrollment" testId="button-open-enrollment-wizard" />;
}
