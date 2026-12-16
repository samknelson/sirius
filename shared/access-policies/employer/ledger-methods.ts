import { definePolicy, registerPolicy, type PolicyContext } from "../index";
import { checkEmployerPaymentAssignment } from "./payment-assignment";
const policy = definePolicy({
  id: "employer.ledger.methods.manage.own",
  description: "Manage saved payment methods for any employer currently assigned to your contact",
  scope: "entity",
  entityType: "employer",
  component: "ledger",
  noAdminBypass: true,
  skipCache: true,
  describeRequirements: () => [
    {
      all: [
        { permission: "employer.ledger.methods.manage.own" },
        { attribute: "contact currently assigned to this employer" },
      ],
    },
  ],
  async evaluate(ctx: PolicyContext) {
    return checkEmployerPaymentAssignment(ctx, "employer.ledger.methods.manage.own");
  },
});
registerPolicy(policy);
export default policy;