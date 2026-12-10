import { eventBus, EventType } from "../../../../server/services/event-bus";
import { isComponentEnabledSync } from "../../../../server/services/component/cache";
import { isLobMailingConfirmedEvent } from "../../../../server/services/comm/callback-handlers/lob";
import { storage } from "../../../../server/storage";

export function registerAppealMailStatus(): void {
  eventBus.on({
    name: "bao-appeal-mail-status",
    description: "Link and advance BAO appeal notices after confirmed mailing",
    event: EventType.COMM_STATUS_CALLBACK_APPLIED,
    handler: async ({ commId, medium, providerId, providerStatus }) => {
      if (!isComponentEnabledSync("sitespecific.bao") || medium !== "postal" ||
          providerId !== "lob" || !isLobMailingConfirmedEvent(providerStatus)) return;
      if (await storage.baoCases.tableExists()) {
        await storage.baoCases.reconcileAppealNoticeComm(commId);
        await storage.baoCases.promoteAppealAfterConfirmedMailing(commId);
      }
    },
  });
}
