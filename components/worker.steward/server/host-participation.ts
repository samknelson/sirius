import { alterHooks } from "../../../shared/alter";
import { stewardContactsHook } from "../../../server/services/steward-contacts";
import { participantWorkerFactsHook } from "../../../server/services/participant-worker-facts";
import { storage } from "../../../server/storage/database";
import { getStewardContacts } from "./storage/steward-contacts";
export function registerStewardHostParticipation() {
  alterHooks.register(stewardContactsHook, {
    id: "worker.steward.contacts", component: "worker.steward", priority: 10,
    description: "Supply steward contacts",
    metadata: {},
    alter: () => getStewardContacts(),
  });
  alterHooks.register(participantWorkerFactsHook, {
    id: "worker.steward.participant", component: "worker.steward", priority: 10,
    description: "Classify a worker's steward participation", metadata: {},
    async alter(value, { workerId }) {
      return { ...value, isSteward: await storage.workerStewardAssignments.isWorkerSteward(workerId) };
    },
  });
}
