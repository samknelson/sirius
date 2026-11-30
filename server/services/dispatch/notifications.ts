import { eventBus, EventType, type DispatchSavedPayload } from "../event-bus";
import { sendSms } from "../comm/senders/sms";
import { sendEmail } from "../comm/senders/email";
import { sendInapp } from "../comm/senders/inapp";
import { storage } from "../../storage";
import { logger } from "../../logger";
import { isComponentEnabledSync, isCacheInitialized } from "../component/cache";
import { createUnifiedOptionsStorage } from "../../storage/unified-options";
import { createDispatchJobStorage } from "../../storage/dispatch/jobs";
import { createDispatchStorage } from "../../storage/dispatch/dispatches";
import type {
  JobTypeData,
  NotificationMedia,
} from "@shared/schema/dispatch/eligibility-config";
import type { Comm } from "@shared/schema";
import { absoluteUrl } from "../../utils/base-url";
import { alterHooks } from "@shared/alter";

interface DispatchNotificationMessage {
  smsMessage: string;
  emailSubject: string;
  emailBody: string;
  inappTitle: string;
  inappBody: string;
}

export const dispatchNotificationMessageHook = alterHooks.declareSync<
  DispatchNotificationMessage, { employerName: string; dispatchUrl: string }
>({
  id: "dispatch.notification-message",
  description: "Alter dispatch offer notification text",
  semantics: "Changes content only; recipients, channels, consent and dispatch authorization are unchanged.",
});

const SERVICE_NAME = "dispatch-notifications";
const COMPONENT_ID = "dispatch";

interface WorkerContactInfo {
  workerId: string;
  contactId: string;
  contactName: string;
  phoneNumber: string | null;
  email: string | null;
  userId: string | null;
}

async function getWorkerContactInfo(
  workerId: string,
): Promise<WorkerContactInfo | null> {
  const worker = await storage.workers.getWorker(workerId);
  if (!worker) {
    logger.warn(`Worker not found for dispatch notification`, {
      service: SERVICE_NAME,
      workerId,
    });
    return null;
  }

  const contact = await storage.contacts.getContact(worker.contactId);
  if (!contact) {
    logger.warn(`Contact not found for dispatch notification`, {
      service: SERVICE_NAME,
      workerId,
      contactId: worker.contactId,
    });
    return null;
  }

  const phoneNumbers =
    await storage.contacts.phoneNumbers.getPhoneNumbersByContact(contact.id);
  const primaryPhone = phoneNumbers.find((p) => p.isPrimary && p.isActive);
  const activePhone = primaryPhone || phoneNumbers.find((p) => p.isActive);

  const user = contact.email
    ? await storage.users.getUserByEmail(contact.email)
    : null;

  const contactName =
    contact.displayName ||
    [contact.given, contact.family].filter(Boolean).join(" ") ||
    "Worker";

  return {
    workerId,
    contactId: contact.id,
    contactName,
    phoneNumber: activePhone?.phoneNumber || null,
    email: contact.email || null,
    userId: user?.id || null,
  };
}

async function getJobNotificationConfig(
  jobId: string,
  dispatchId: string,
): Promise<{
  employerName: string;
  notificationMedia: NotificationMedia[];
  dispatchUrl: string;
} | null> {
  const jobStorage = createDispatchJobStorage();
  const unifiedOptionsStorage = createUnifiedOptionsStorage();

  const job = await jobStorage.getWithRelations(jobId);
  if (!job) {
    logger.warn(`Dispatch job not found for notification`, {
      service: SERVICE_NAME,
      jobId,
    });
    return null;
  }

  const employerName = job.employer?.name || "Employer";

  let notificationMedia: NotificationMedia[] = [];
  if (job.jobTypeId) {
    const jobType = await unifiedOptionsStorage.get(
      "dispatch-job-type",
      job.jobTypeId,
    );
    if (jobType) {
      const jobTypeData = jobType.data as JobTypeData | null;
      notificationMedia = jobTypeData?.notificationMedia || [];
    }
  }

  const dispatchUrl = absoluteUrl(`/dispatch/${dispatchId}`);

  return {
    employerName,
    notificationMedia,
    dispatchUrl,
  };
}

function buildNotificationMessage(
  employerName: string,
  dispatchUrl: string,
): {
  smsMessage: string;
  emailSubject: string;
  emailBody: string;
  inappTitle: string;
  inappBody: string;
} {
  const messageText = `A new dispatch offer from ${employerName} is available for you. Click here to view details and respond: ${dispatchUrl}. Reply STOP to opt out.`;

  return alterHooks.runSync(dispatchNotificationMessageHook, {
    smsMessage: messageText,
    emailSubject: `Job Offer from ${employerName}`,
    emailBody: messageText,
    inappTitle: `Job Offer`,
    inappBody: `Job offer from ${employerName}.`,
  }, { employerName, dispatchUrl });
}

async function sendDispatchNotifications(
  dispatchId: string,
  workerInfo: WorkerContactInfo,
  jobConfig: {
    employerName: string;
    notificationMedia: NotificationMedia[];
    dispatchUrl: string;
  },
): Promise<{ commIds: string[]; anyConfirmed: boolean }> {
  const commIds: string[] = [];
  let anyConfirmed = false;
  const messages = buildNotificationMessage(
    jobConfig.employerName,
    jobConfig.dispatchUrl,
  );

  for (const medium of jobConfig.notificationMedia) {
    try {
      let result: { success: boolean; comm?: Comm; error?: string } | null =
        null;

      switch (medium) {
        case "sms":
          if (workerInfo.phoneNumber) {
            result = await sendSms({
              contactId: workerInfo.contactId,
              toPhoneNumber: workerInfo.phoneNumber,
              message: messages.smsMessage,
            });
            if (result.comm) {
              commIds.push(result.comm.id);
              if (COMM_CONFIRMED_STATUSES.has(result.comm.status))
                anyConfirmed = true;
            }
            logger.info(
              `SMS notification ${result.success ? "accepted" : "failed"} for dispatch`,
              {
                service: SERVICE_NAME,
                dispatchId,
                workerId: workerInfo.workerId,
                success: result.success,
                error: result.error,
              },
            );
          } else {
            logger.warn(`No phone number available for SMS notification`, {
              service: SERVICE_NAME,
              dispatchId,
              workerId: workerInfo.workerId,
            });
          }
          break;

        case "email":
          if (workerInfo.email) {
            result = await sendEmail({
              contactId: workerInfo.contactId,
              toEmail: workerInfo.email,
              toName: workerInfo.contactName,
              subject: messages.emailSubject,
              bodyText: messages.emailBody,
            });
            if (result.comm) {
              commIds.push(result.comm.id);
              if (COMM_CONFIRMED_STATUSES.has(result.comm.status))
                anyConfirmed = true;
            }
            logger.info(
              `Email notification ${result.success ? "accepted" : "failed"} for dispatch`,
              {
                service: SERVICE_NAME,
                dispatchId,
                workerId: workerInfo.workerId,
                success: result.success,
                error: result.error,
              },
            );
          } else {
            logger.warn(`No email available for email notification`, {
              service: SERVICE_NAME,
              dispatchId,
              workerId: workerInfo.workerId,
            });
          }
          break;

        case "in-app":
          if (workerInfo.userId) {
            result = await sendInapp({
              contactId: workerInfo.contactId,
              userId: workerInfo.userId,
              title: messages.inappTitle,
              body: messages.inappBody,
              linkUrl: jobConfig.dispatchUrl,
              linkLabel: "View Details",
            });
            if (result.comm) {
              commIds.push(result.comm.id);
              if (COMM_CONFIRMED_STATUSES.has(result.comm.status))
                anyConfirmed = true;
            }
            logger.info(
              `In-app notification ${result.success ? "accepted" : "failed"} for dispatch`,
              {
                service: SERVICE_NAME,
                dispatchId,
                workerId: workerInfo.workerId,
                success: result.success,
                error: result.error,
              },
            );
          } else {
            logger.warn(`No user account available for in-app notification`, {
              service: SERVICE_NAME,
              dispatchId,
              workerId: workerInfo.workerId,
            });
          }
          break;

        default:
          logger.warn(`Unknown notification medium: ${medium}`, {
            service: SERVICE_NAME,
            dispatchId,
          });
      }
    } catch (error: any) {
      logger.error(`Failed to send ${medium} notification for dispatch`, {
        service: SERVICE_NAME,
        dispatchId,
        workerId: workerInfo.workerId,
        medium,
        error: error?.message || String(error),
      });
    }
  }

  return { commIds, anyConfirmed };
}

async function handleDispatchSaved(
  payload: DispatchSavedPayload,
): Promise<void> {
  if (!isCacheInitialized()) {
    logger.debug(
      `Component cache not initialized, skipping dispatch notification`,
      {
        service: SERVICE_NAME,
      },
    );
    return;
  }

  if (!isComponentEnabledSync(COMPONENT_ID)) {
    logger.debug(
      `${COMPONENT_ID} component not enabled, skipping dispatch notification`,
      {
        service: SERVICE_NAME,
      },
    );
    return;
  }

  if (payload.status !== "notified") {
    return;
  }

  if (payload.previousStatus === "notified") {
    return;
  }

  logger.info(`Processing dispatch notification`, {
    service: SERVICE_NAME,
    dispatchId: payload.dispatchId,
    workerId: payload.workerId,
    jobId: payload.jobId,
    previousStatus: payload.previousStatus,
  });

  try {
    const workerInfo = await getWorkerContactInfo(payload.workerId);
    if (!workerInfo) {
      logger.warn(
        `Could not get worker contact info for dispatch notification`,
        {
          service: SERVICE_NAME,
          dispatchId: payload.dispatchId,
          workerId: payload.workerId,
        },
      );
      return;
    }

    const jobConfig = await getJobNotificationConfig(
      payload.jobId,
      payload.dispatchId,
    );
    if (!jobConfig) {
      logger.warn(`Could not get job config for dispatch notification`, {
        service: SERVICE_NAME,
        dispatchId: payload.dispatchId,
        jobId: payload.jobId,
      });
      return;
    }

    if (jobConfig.notificationMedia.length === 0) {
      logger.debug(
        `No notification media configured for job type, skipping notification`,
        {
          service: SERVICE_NAME,
          dispatchId: payload.dispatchId,
          jobId: payload.jobId,
        },
      );
      return;
    }

    const { commIds } = await sendDispatchNotifications(
      payload.dispatchId,
      workerInfo,
      jobConfig,
    );

    if (commIds.length > 0) {
      const dispatchStorage = createDispatchStorage();
      await dispatchStorage.update(payload.dispatchId, { commIds });

      logger.info(`Updated dispatch with comm IDs`, {
        service: SERVICE_NAME,
        dispatchId: payload.dispatchId,
        commIds,
      });
    }
  } catch (error: any) {
    logger.error(`Failed to process dispatch notification`, {
      service: SERVICE_NAME,
      dispatchId: payload.dispatchId,
      error: error?.message || String(error),
    });
  }
}

const COMM_CONFIRMED_STATUSES = new Set(["sent", "delivered"]);

export async function handleCommStatusForDispatches(
  commId: string,
  newCommStatus: string,
): Promise<void> {
  try {
    const dispatchStorage = createDispatchStorage();
    const dispatch = await dispatchStorage.findByCommId(commId);

    if (!dispatch) {
      return;
    }

    if (
      dispatch.status === "pending" &&
      COMM_CONFIRMED_STATUSES.has(newCommStatus)
    ) {
      const statusResult = await dispatchStorage.setStatus(
        dispatch.id,
        "notified",
      );
      if (statusResult.success) {
        logger.info(`Dispatch set to notified after confirmed delivery`, {
          service: SERVICE_NAME,
          dispatchId: dispatch.id,
          commId,
          commStatus: newCommStatus,
        });
      } else {
        logger.warn(`Failed to set dispatch to notified`, {
          service: SERVICE_NAME,
          dispatchId: dispatch.id,
          error: statusResult.error,
        });
      }
    }
  } catch (error: any) {
    logger.error(`Error handling comm status for dispatches`, {
      service: SERVICE_NAME,
      commId,
      error: error?.message || String(error),
    });
  }
}

let handlerId: string | null = null;

export function initDispatchNotifications(): void {
  if (handlerId) {
    logger.warn(`Dispatch notifications already initialized`, {
      service: SERVICE_NAME,
    });
    return;
  }

  handlerId = eventBus.on({
    name: "dispatch-notifications",
    description: "Sends SMS/email notifications when a dispatch is created or its status changes.",
    event: EventType.DISPATCH_SAVED,
    handler: handleDispatchSaved,
  });

  logger.info(`Dispatch notifications service initialized`, {
    service: SERVICE_NAME,
  });
}

export function stopDispatchNotifications(): void {
  if (handlerId) {
    eventBus.off(handlerId);
    handlerId = null;
    logger.info(`Dispatch notifications service stopped`, {
      service: SERVICE_NAME,
    });
  }
}
