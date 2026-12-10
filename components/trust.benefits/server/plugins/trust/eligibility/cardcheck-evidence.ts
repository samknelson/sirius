import { optionalComponentStorage } from "../../../../../../server/services/component/optional-storage";

/** Consumer-owned read contract: Benefits never imports optional Card Check schema. */
interface DefinitionEvidence {
  getCardcheckDefinitionById(id: string): Promise<{ id: string; name: string } | undefined>;
}
interface SignedEvidence {
  getSignedWorkerIds(workerIds: string[], definitionIds?: string[]): Promise<string[]>;
}

export function cardcheckEvidence(storage: object) {
  const definitions = optionalComponentStorage<DefinitionEvidence>(
    storage, "cardcheck", "cardcheckDefinitions",
    (value): value is DefinitionEvidence => value !== null && typeof value === "object"
      && typeof Reflect.get(value, "getCardcheckDefinitionById") === "function",
  );
  const cards = optionalComponentStorage<SignedEvidence>(
    storage, "cardcheck", "cardchecks",
    (value): value is SignedEvidence => value !== null && typeof value === "object"
      && typeof Reflect.get(value, "getSignedWorkerIds") === "function",
  );
  return definitions && cards ? { definitions, cards } : undefined;
}
