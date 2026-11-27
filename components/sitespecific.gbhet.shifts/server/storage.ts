import { createGbhetShiftsStorage } from "./storage/sitespecific/gbhet/shifts";
import { createWizardWorkLocationMappingStorage } from "./storage/wizard-work-location-mappings";
export function createStorage() {
 return { gbhetShifts: createGbhetShiftsStorage(), wizardWorkLocationMappings: createWizardWorkLocationMappingStorage() };
}
