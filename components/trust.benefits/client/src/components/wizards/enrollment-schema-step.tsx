import type { ReactNode } from "react";
import type { SchemaFormStepProps } from "@/components/wizards/framework/SchemaFormStep";
import { EnrollmentSubmitOnNextStep } from "./framework/enrollment/EnrollmentDateStep";

export default function EnrollmentSchemaStep(props: SchemaFormStepProps & { children: ReactNode }) {
  if (!props.step.submitOnNext ||
      !["benefit_election_enrollment", "life_event_enrollment"].includes(props.wizardType)) {
    return props.children;
  }
  return <EnrollmentSubmitOnNextStep wizardId={props.wizardId} wizardType={props.wizardType} step={props.step} data={props.data} />;
}
