import { scanAllWorkers } from "../../../../services/btu-member-status-scan";
import { registerCronPlugin } from "../registry";
import type { CronJobContext, CronJobResult } from "../types";

registerCronPlugin({
  metadata: {
    id: 'btu-member-status-scan',
    name: 'BTU Member Status Scan',
    description: 'BTU: scans all active workers and updates their member status based on card check and dues payment history',
    singleton: true,
    requiredComponent: "sitespecific.btu",
    requiredComponents: ["cardcheck"],
  },
  defaultSchedule: '0 7 * * *', // Daily at 7 AM
  defaultEnabled: true,

  async execute(context: CronJobContext): Promise<CronJobResult> {
    const result = await scanAllWorkers(context.mode);

    return {
      message: context.mode === 'live'
        ? `Scanned ${result.totalScanned} workers: ${result.changed} updated, ${result.unchanged} unchanged, ${result.errors} errors`
        : `Would update ${result.changed} of ${result.totalScanned} workers (${result.unchanged} unchanged, ${result.errors} errors)`,
      metadata: {
        totalScanned: result.totalScanned,
        changed: result.changed,
        unchanged: result.unchanged,
        errors: result.errors,
        toMember: result.details.toMember,
        toPending: result.details.toPending,
        toDelinquent: result.details.toDelinquent,
        toNonMember: result.details.toNonMember,
      },
    };
  },
});
