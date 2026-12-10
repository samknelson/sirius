import { EligibilityPlugin } from "../base";
import {
  EligibilityContext,
  EligibilityResult,
  EligibilityPluginMetadata,
  BaseEligibilityConfig,
} from "../types";
import { registerEligibilityPlugin } from "../registry";
import { storage } from "../../../../../../../server/storage/database";
import { cardcheckEvidence } from "../cardcheck-evidence";

interface CardcheckConfig extends BaseEligibilityConfig {
  cardcheckDefinitionId: string;
}

class CardcheckPlugin extends EligibilityPlugin<CardcheckConfig> {
  readonly metadata: EligibilityPluginMetadata = {
    id: "cardcheck",
    name: "Cardcheck",
    description:
      "Worker must have a signed cardcheck of the specified definition to be eligible.",
    requiredComponent: "cardcheck",
    unavailableBehavior: "refuse",
    needsReadOnlyDb: true,
    configSchema: {
      type: "object",
      required: ["cardcheckDefinitionId"],
      properties: {
        cardcheckDefinitionId: {
          type: "string",
          title: "Cardcheck definition",
          description:
            "Worker must have a cardcheck of this definition with status 'signed' to be eligible.",
          minLength: 1,
          "x-options-resource": "cardcheck-definition",
        },
      },
    },
  };

  async validateConfig(config: unknown): Promise<{ valid: boolean; errors?: string[] }> {
    const base = await super.validateConfig(config);
    if (!base.valid) return base;
    const c = (config ?? {}) as CardcheckConfig;
    if (!c.cardcheckDefinitionId || typeof c.cardcheckDefinitionId !== "string") {
      return { valid: false, errors: ["cardcheckDefinitionId is required"] };
    }
    const evidence = cardcheckEvidence(storage);
    if (!evidence) return { valid: false, errors: ["Card Check is unavailable"] };
    const def = await evidence.definitions.getCardcheckDefinitionById(
      c.cardcheckDefinitionId,
    );
    if (!def) {
      return {
        valid: false,
        errors: [`Unknown cardcheck definition: ${c.cardcheckDefinitionId}`],
      };
    }
    return { valid: true };
  }

  async evaluate(
    context: EligibilityContext,
    config: CardcheckConfig,
  ): Promise<EligibilityResult> {
    const evidence = cardcheckEvidence(storage);
    if (!evidence) return { eligible: false, reason: "Configured Card Check requirement is unavailable" };
    const def = await evidence.definitions.getCardcheckDefinitionById(
      config.cardcheckDefinitionId,
    );
    if (!def) {
      return {
        eligible: false,
        reason: `Configured cardcheck definition (${config.cardcheckDefinitionId}) no longer exists`,
      };
    }

    const signedIds = await evidence.cards.getSignedWorkerIds(
      [context.subscriberWorker.id], [config.cardcheckDefinitionId],
    );
    const hasSigned = signedIds.includes(context.subscriberWorker.id);

    if (hasSigned) {
      return {
        eligible: true,
        reason: `Worker has a signed ${def.name} cardcheck`,
      };
    }
    return {
      eligible: false,
      reason: `Worker has no signed ${def.name} cardcheck`,
    };
  }
}

const plugin = new CardcheckPlugin();
registerEligibilityPlugin(plugin);

export { CardcheckPlugin };
