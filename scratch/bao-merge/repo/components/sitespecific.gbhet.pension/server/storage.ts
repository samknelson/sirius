import { createGbhetPensionStorage } from "./storage/sitespecific/gbhet/pension";
export function createStorage() {
  return { gbhetPension: createGbhetPensionStorage() };
}
