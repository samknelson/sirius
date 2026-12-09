import { getStorage } from "../../../server/storage/registry";
import { workerSkillStorage, type WorkerSkillStorage } from "./storage/workers/skills";

export function createStorage(): { workerSkills: WorkerSkillStorage } {
  return {
    get workerSkills() { return getStorage(workerSkillStorage); },
  };
}
