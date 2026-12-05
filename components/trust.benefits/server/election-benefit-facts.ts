import { alterHooks, type AlterHook } from "@shared/alter";
import { storage } from "../../../server/storage";
import { optionalComponentStorage } from "../../../server/services/component/optional-storage";
import type { getClient } from "../../../server/storage/transaction-context";
import { readElectionBenefitFacts } from "./storage/election-benefit-facts";

type BenefitFacts = Awaited<ReturnType<typeof readElectionBenefitFacts>>;
interface ElectionIntegration {
  readonly benefitFactsHook: AlterHook<
    readonly BenefitFacts[number][] | null,
    { ids: readonly string[]; client: ReturnType<typeof getClient> }
  >;
}

function acceptsElectionIntegration(value: unknown): value is ElectionIntegration {
  if (value === null || typeof value !== "object") return false;
  const hook: unknown = Reflect.get(value, "benefitFactsHook");
  return hook !== null && typeof hook === "object"
    && Reflect.get(hook, "id") === "trust-elections.benefit-facts"
    && typeof Reflect.get(hook, "description") === "string"
    && typeof Reflect.get(hook, "semantics") === "string";
}

export function registerElectionBenefitFacts(): void {
  // This is optional enrichment, not a source import or an Elections prerequisite.
  // Register even when Elections is disabled so a later enable needs no rewiring.
  const elections = optionalComponentStorage(
    storage, "trust.elections", "workerTrustElections", acceptsElectionIntegration,
    { includeDisabled: true },
  );
  if (!elections) return;
  alterHooks.register(elections.benefitFactsHook, {
    id: "trust-benefits.election-benefit-facts",
    description: "Supply benefit labels and type rules to election computations",
    component: "trust.benefits",
    priority: 0,
    metadata: {},
    alter: (_previous, { ids, client }) => readElectionBenefitFacts(ids, client),
  });
}
