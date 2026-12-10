import { registerCronPlugin } from "../../../../../../../server/plugins/system/cron/registry";
import { storage } from "../../../../../../../server/storage";
import { terminateStaleBaoEmployment } from "../../../../services/bao-stale-employment-termination";

registerCronPlugin({
  metadata: {
    id: "bao-stale-employment-termination",
    name: "BAO Stale Employment Termination",
    description: "Records zero-hour non-employed history after 12 full intervening work months without a report. Catches up at the first eligible month, including historical months. Choose a status with Employed=false before testing or running live.",
    requiredComponent: "sitespecific.bao",
    singleton: true,
  },
  defaultSchedule: "0 5 * * *",
  defaultEnabled: false,
  configSchema: {
    type: "object",
    required: ["terminationStatusId"],
    properties: {
      terminationStatusId: {
        type: "string",
        minLength: 1,
        title: "Termination status",
        description: "Select an existing employment status with Employed=false. Live runs change authoritative history and may create historical entries.",
        "x-options-resource": "employment-status",
      },
    },
  },
  async validateSettings(data) {
    try {
      await storage.baoStaleEmployment.assertTerminationStatus(data.terminationStatusId);
      return { valid: true };
    } catch {
      return { valid: false, errors: ["Select an existing Termination status with Employed=false."] };
    }
  },
  async execute(context) {
    const result = await terminateStaleBaoEmployment(context.mode, context.settings.terminationStatusId);
    const message = `${context.mode === "test" ? "Test only" : "Live"}: ${result.candidates} candidates, ${result.prospective} prospective, ${result.created} created, ${result.skipped} skipped, ${result.conflicted} conflicted, ${result.failed} failed.`;
    // The existing scheduler marks thrown runs as error and retains this safe,
    // bounded summary. Committed items are not replayed; failures can retry.
    if (result.failed) throw new Error(`${message} Retry failed relationships after checking hours/charge configuration and database availability.`);
    return { message, metadata: { ...result } };
  },
});
