import type { ReactNode } from "react";
import type { SchemaFormStepProps } from "@/components/wizards/framework/SchemaFormStep";
import { EnrollmentSubmitOnNextStep } from "../../../trust.benefits/client/src/components/wizards/framework/enrollment/EnrollmentDateStep";

export default function BaoEnrollmentSchemaStep(props: SchemaFormStepProps & { children: ReactNode }) {
  if (!props.step.submitOnNext ||
      !["open_enrollment_enrollment", "bao_cobra_enrollment"].includes(props.wizardType)) {
    return props.children;
  }
  return <EnrollmentSubmitOnNextStep wizardId={props.wizardId} wizardType={props.wizardType} step={props.step} data={props.data} />;
}
