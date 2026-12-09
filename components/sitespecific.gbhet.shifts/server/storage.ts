import { getStorage } from "../../../server/storage/registry";
import { gbhetShiftsStorage } from "./storage/sitespecific/gbhet/shifts";
import { wizardWorkLocationMappingStorage } from "./storage/wizard-work-location-mappings";

export function createStorage() {
  return {
    get gbhetShifts() { return getStorage(gbhetShiftsStorage); },
    get wizardWorkLocationMappings() { return getStorage(wizardWorkLocationMappingStorage); },
  };
}
