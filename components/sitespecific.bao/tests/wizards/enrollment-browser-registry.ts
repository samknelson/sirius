import { wizardComponentRegistry as sharedComponents } from "../../../trust.benefits/tests/wizards/enrollment-browser-registry";
import { CobraCoveredPeopleStep } from "../../client/src/plugins/wizards/bao_cobra_enrollment/CobraCoveredPeopleStep";
import { CobraReviewPostStep } from "../../client/src/plugins/wizards/bao_cobra_enrollment/CobraReviewPostStep";

export const wizardComponentRegistry = {
  resolve(name: string) {
    if (name.endsWith(":CobraCoveredPeopleStep")) return CobraCoveredPeopleStep;
    if (name.endsWith(":CobraReviewPostStep")) return CobraReviewPostStep;
    return sharedComponents.resolve(name);
  },
};
