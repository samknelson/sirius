import { getStorage } from "../../../server/storage/registry";
import { t631InterviewsStorage } from "./storage/sitespecific/t631/interviews";

export function createStorage() {
  return {
    get t631Interviews() { return getStorage(t631InterviewsStorage); },
  };
}
