import { storage } from "../../../../server/storage";
import { logger } from "../../../../server/logger";
import { onAfterCommit } from "../../../../server/storage/transaction-context";
import { eventBus, EventType, type EmployerIndustrySavedPayload } from "../../../../server/services/event-bus";
import { isCacheInitialized, isComponentEnabledSync } from "../../../../server/services/component/cache";
import { enqueueMonthScan } from "../../../trust.benefits.scan/server/services/wmb-scan-queue";
import { requestWmbAutoRescanDrain } from "../../../trust.benefits.scan/server/services/wmb-auto-rescan";

const SERVICE_NAME = "bao-industry-benefits-rescan";
let handlerId: string | undefined;

function active(): boolean {
  return isCacheInitialized() && isComponentEnabledSync("sitespecific.bao") && isComponentEnabledSync("trust.benefits");
}

async function handleEmployerIndustrySaved(payload: EmployerIndustrySavedPayload): Promise<void> {
  if (!active()) return;
  // Thresholds resolve through industry. Defer until the employer update commits.
  onAfterCommit(() => {
    if (!active()) return;
    void (async () => {
      try {
        const now = new Date();
        const month = now.getMonth() + 1;
        const year = now.getFullYear();
        const result = await enqueueMonthScan(
          storage, month, year, { type: "employer", employerId: payload.employerId }, "auto_industry_bulk",
        );
        logger.info("Auto-enqueued employer-scoped WMB rescan after industry change", {
          service: SERVICE_NAME, employerId: payload.employerId,
          previousIndustryId: payload.previousIndustryId, newIndustryId: payload.newIndustryId,
          month, year, queuedCount: result.queuedCount,
        });
        requestWmbAutoRescanDrain();
      } catch (err) {
        logger.error("Failed to enqueue WMB rescan after employer industry change", {
          service: SERVICE_NAME, employerId: payload.employerId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
  });
}

export function registerIndustryBenefitsRescan(): void {
  if (handlerId) return;
  handlerId = eventBus.on({
    name: "wmb-auto-rescan-industry",
    description: "Enqueues a current-month employer rescan when industry changes affect BAO thresholds.",
    event: EventType.EMPLOYER_INDUSTRY_SAVED,
    handler: handleEmployerIndustrySaved,
  });
}

export function shutdownIndustryBenefitsRescan(): void {
  if (handlerId) eventBus.off(handlerId);
  handlerId = undefined;
}
