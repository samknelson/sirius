import { z } from "zod";
import type { JsonSchema } from "@shared/json-schema-form";
import { validateAgainstSchema } from "../../../../../../../server/utils/json-schema-validator";
import { storage } from "../../../../../../../server/storage/database";
import { createUnifiedOptionsStorage } from "../../../../../../../server/storage/unified-options";

const unifiedOptionsStorage = createUnifiedOptionsStorage();

const scanConfigSchema = z.object({
  appliesTo: z.array(z.enum(["start", "continue"])).min(1, "Must apply to at least one scan type"),
});
interface RelationshipTypeConfig extends z.infer<typeof scanConfigSchema> {
  allowedRelationTypeIds: string[];
  allowSelf: boolean;
}

interface RelationshipEligibilityContext {
  subscriberWorker: { id: string };
  dependentWorker: { id: string };
  asOfMonth: number;
  asOfYear: number;
}

function endOfMonth(year: number, month: number): Date {
  const d = new Date(year, month - 1, 1);
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return d;
}

function formatDate(d: Date): string {
  return d.toISOString().split("T")[0];
}

async function lookupRelationTypeName(id: string): Promise<string> {
  const opt = await unifiedOptionsStorage.get("worker-relation-type", id);
  return opt?.name ?? id;
}

async function lookupAllowedNames(ids: string[]): Promise<string> {
  if (ids.length === 0) return "(none)";
  const names = await Promise.all(ids.map(lookupRelationTypeName));
  return names.join(", ");
}

class RelationshipTypePlugin {
  readonly metadata: {
    id: string; requiredComponent?: string; unavailableBehavior?: "refuse";
    name: string; description: string; configSchema: JsonSchema;
  } = {
    id: "relationship-type",
    requiredComponent: "worker.relations",
    unavailableBehavior: "refuse",
    name: "Relationship Type",
    description:
      "Dependent is eligible only when its relationship to the subscriber is one of the configured types (active on the as-of date). Optionally allows the subscriber themselves (no relationship) to qualify.",
    configSchema: {
      type: "object",
      required: ["allowedRelationTypeIds", "allowSelf"],
      properties: {
        allowedRelationTypeIds: {
          type: "array",
          title: "Allowed relationship types",
          description:
            "An active relationship of one of these types between the subscriber and the dependent makes the dependent eligible.",
          items: { type: "string", format: "uuid" },
          uniqueItems: true,
          default: [],
          "x-options-resource": "worker-relation-type",
        },
        allowSelf: {
          type: "boolean",
          title: "Allow self (subscriber is the dependent)",
          description:
            "When enabled, the subscriber themselves passes this rule even when no relationship row exists.",
          default: false,
        },
      },
    },
  };

  async evaluate(
    context: RelationshipEligibilityContext,
    config: RelationshipTypeConfig,
  ): Promise<{ eligible: boolean; reason?: string }> {
    const allowed = config.allowedRelationTypeIds ?? [];
    const allowSelf = config.allowSelf === true;
    const isSelf = context.subscriberWorker.id === context.dependentWorker.id;

    if (isSelf) {
      if (allowSelf) {
        return {
          eligible: true,
          reason: "Subscriber is the dependent and self is allowed",
        };
      }
      return {
        eligible: false,
        reason: "Subscriber is the dependent and self is not allowed",
      };
    }

    const asOfDate = endOfMonth(context.asOfYear, context.asOfMonth);
    const asOfStr = formatDate(asOfDate);

    const relation = await storage.workerRelations.findActiveBetween(
      context.subscriberWorker.id,
      context.dependentWorker.id,
      asOfDate,
    );

    if (!relation) {
      return {
        eligible: false,
        reason: `No active relationship between subscriber and dependent on ${asOfStr}`,
      };
    }

    if (allowed.includes(relation.relationType)) {
      const typeName = await lookupRelationTypeName(relation.relationType);
      return {
        eligible: true,
        reason: `Active "${typeName}" relationship on ${asOfStr}`,
      };
    }

    const [actualName, allowedNames] = await Promise.all([
      lookupRelationTypeName(relation.relationType),
      lookupAllowedNames(allowed),
    ]);
    return {
      eligible: false,
      reason: `Active relationship type "${actualName}" is not in the allowed list: ${allowedNames}`,
    };
  }

  async validateConfig(config: unknown): Promise<{ valid: boolean; errors?: string[] }> {
    const base = scanConfigSchema.safeParse(config);
    if (!base.success) return {
      valid: false,
      errors: base.error.errors.map(error => `${error.path.join(".")}: ${error.message}`),
    };
    const result = validateAgainstSchema(this.metadata.configSchema, config);
    return result.valid ? { valid: true } : { valid: false, errors: result.errors };
  }
  appliesToScanType(config: z.infer<typeof scanConfigSchema>, scanType: "start" | "continue"): boolean {
    return config.appliesTo.includes(scanType);
  }
  hoursForwardImpactMonths(_config: RelationshipTypeConfig): number { return 0; }
}

export const relationshipTypeEligibilityPlugin = new RelationshipTypePlugin();

export { RelationshipTypePlugin };
