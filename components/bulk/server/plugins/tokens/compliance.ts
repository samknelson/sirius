import { employers } from "@shared/schema";
import { complianceReportSnapshotSchema } from "@shared/employer-compliance";
import { alterHooks } from "../../../../../shared/alter";
import { complianceTokenReportHook } from "../../../../../server/plugins/tokens/plugins/compliance";
import { registerTokenPlugin } from "../../../../../server/plugins/tokens/registry";
import { memo, tokenEntityOf, type TokenEvalContext } from "../../../../../server/plugins/tokens/types";

async function savedReport(ctx: TokenEvalContext) {
  const participant = tokenEntityOf(ctx.roots.bulk_participant, "bulk_participant");
  if (typeof participant?.row.messageId !== "string") return null;
  const messageId = participant.row.messageId;
  return memo(ctx, `compliance-report:${messageId}`, async () => {
    const message = await ctx.storage.bulkMessages.getById(messageId);
    const data = message?.data as Record<string, unknown> | null;
    if (!data || !Object.prototype.hasOwnProperty.call(data, "complianceReport")) return null;
    const parsed = complianceReportSnapshotSchema.safeParse(data.complianceReport);
    if (!parsed.success) throw new Error("The saved compliance report is invalid");
    return parsed.data;
  });
}
export function registerComplianceTokens() {
  alterHooks.register(complianceTokenReportHook, {
    id: "bulk.compliance-report", component: "bulk", priority: 0, metadata: {},
    description: "Resolve the bulk container's frozen compliance report",
    alter: async (previous, { ctx }) => await savedReport(ctx) ?? previous,
  });
}
registerTokenPlugin({
  metadata: {
    id: "token.bulk_participant.compliance_employer",
    name: "Compliance report employer",
    description: "The employer this recipient was queued for by the compliance report",
    segmentName: "compliance_employer",
    inputTypes: ["bulk_participant"], outputType: "employer",
    requiredComponent: "ledger", requiredComponents: ["bulk"],
  },
  async resolve(entity, _args, ctx) {
    const participant = tokenEntityOf(entity, "bulk_participant");
    const report = await savedReport(ctx);
    if (!report || typeof participant?.row.contactId !== "string") {
      throw new Error("This letter requires a bulk message queued from Employer Compliance");
    }
    const id = report.employerByContact[participant.row.contactId];
    const values = report.valuesByEmployer[id];
    if (!values) throw new Error("This recipient is not associated with an employer in the saved compliance report");
    return { kind: "employer", table: employers, row: { id, name: values.employer_name } };
  },
});
