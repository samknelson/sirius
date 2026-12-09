import { getStorage } from "../../../server/storage/registry";
import { grievanceStorage } from "./storage/grievances/grievances";
import { grievanceStatusHistoryStorage } from "./storage/grievances/grievance-status-history";
import { grievanceTimelineTemplateStorage } from "./storage/grievances/grievance-timeline-templates";
import { grievanceNameDenormStorage } from "./storage/system/grievance-name-denorm";
import { grievanceStepsDenormStorage } from "./storage/system/grievance-steps-denorm";

export function createStorage() {
  return {
    get grievanceNameDenorm() { return getStorage(grievanceNameDenormStorage); },
    get grievanceStepsDenorm() { return getStorage(grievanceStepsDenormStorage); },
    get grievances() { return getStorage(grievanceStorage); },
    get grievanceStatusHistory() { return getStorage(grievanceStatusHistoryStorage); },
    get grievanceTimelineTemplates() { return getStorage(grievanceTimelineTemplateStorage); },
  };
}
