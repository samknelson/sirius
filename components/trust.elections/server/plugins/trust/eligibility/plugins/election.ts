import { z } from "zod";
import type { Contact } from "@shared/schema";
import type { WorkerTrustElection } from "../../../../../shared/schema/trust/elections-schema";
import { validateAgainstSchema } from "../../../../../../../server/utils/json-schema-validator";
import { storage } from "../../../../../../../server/storage/database";
import { readTrustRelationships } from "../../../../relationship-evidence";

const electionConfigSchema = z.object({
  appliesTo: z.array(z.enum(["start", "continue"])).min(1, "Must apply to at least one scan type"),
});
type ElectionConfig = z.infer<typeof electionConfigSchema>;

/** Only the facts this optional eligibility implementation consumes. */
interface ElectionContext {
  benefitId?: string;
  asOfMonth: number;
  asOfYear: number;
  subscriberWorker: { id: string };
  dependentWorker: { id: string };
  dependentContact: Pick<Contact, "given" | "family" | "displayName"> | null;
  relationship?: unknown;
  election?: Pick<WorkerTrustElection, "benefitIds" | "relationshipIds"> | null;
  getBenefitName?: (benefitId: string) => Promise<string | undefined>;
}

class ElectionPlugin {
  readonly metadata = {
    id: "election",
    name: "Election",
    description:
      "Eligible when the subscriber's active trust election covers this benefit (and, for dependents, includes the subscriber→dependent relationship).",
    requiredComponent: "trust.elections",
    configSchema: {
      type: "object",
      properties: {},
    },
  } as const;

  async evaluate(
    context: ElectionContext,
    _config: ElectionConfig,
  ): Promise<{ eligible: boolean; reason: string }> {
    if (!context.benefitId) {
      return {
        eligible: false,
        reason: "Election plugin requires benefitId in context",
      };
    }

    const subscriberId = context.subscriberWorker.id;
    const asOfDate = new Date(context.asOfYear, context.asOfMonth, 0);
    const yr = asOfDate.getFullYear();
    const mo = String(asOfDate.getMonth() + 1).padStart(2, "0");
    const dy = String(asOfDate.getDate()).padStart(2, "0");
    const asOfYmd = `${yr}-${mo}-${dy}`;
    const monthName = new Date(context.asOfYear, context.asOfMonth - 1, 1).toLocaleString(
      "default",
      { month: "long" },
    );
    const election = context.election !== undefined ? context.election : await storage.workerTrustElections.getActiveByWorkerAsOf(
      subscriberId,
      asOfYmd,
    );
    if (!election) {
      return {
        eligible: false,
        reason: `Subscriber has no active trust election as of ${monthName} ${context.asOfYear}`,
      };
    }

    const benefitIds = election.benefitIds ?? [];
    if (!benefitIds.includes(context.benefitId)) {
      const benefitLabel = (await context.getBenefitName?.(context.benefitId)) ?? context.benefitId;
      return {
        eligible: false,
        reason: `Active election does not cover benefit "${benefitLabel}"`,
      };
    }

    const isDependentEval =
      !!context.relationship &&
      context.dependentWorker.id !== subscriberId;

    if (isDependentEval) {
      const dependentId = context.dependentWorker.id;
      const relationshipIds = election.relationshipIds ?? [];
      let covered = false;
      const relationships = await readTrustRelationships({ kind: "ids", ids: relationshipIds });
      for (const rel of relationships) {
        if (rel.worker1 === subscriberId && rel.worker2 === dependentId &&
            !!rel.startYmd && rel.startYmd <= asOfYmd &&
            (!rel.endYmd || rel.endYmd >= asOfYmd)) {
          covered = true;
          break;
        }
      }
      const contact = context.dependentContact;
      const fullName = contact
        ? [contact.given, contact.family].filter(Boolean).join(" ").trim()
        : "";
      const dependentLabel =
        fullName || contact?.displayName || dependentId;
      if (!covered) {
        return {
          eligible: false,
          reason: `Active election does not cover dependent ${dependentLabel}`,
        };
      }
      return {
        eligible: true,
        reason: `Active election covers benefit and dependent ${dependentLabel}`,
      };
    }

    return {
      eligible: true,
      reason: "Active election covers this benefit for the subscriber",
    };
  }

  async validateConfig(config: unknown): Promise<{ valid: boolean; errors?: string[] }> {
    const base = electionConfigSchema.safeParse(config);
    if (!base.success) return {
      valid: false,
      errors: base.error.errors.map(error => `${error.path.join(".")}: ${error.message}`),
    };
    const result = validateAgainstSchema(this.metadata.configSchema, config);
    return result.valid ? { valid: true } : { valid: false, errors: result.errors };
  }

  appliesToScanType(config: ElectionConfig, scanType: "start" | "continue"): boolean {
    return config.appliesTo.includes(scanType);
  }

  hoursForwardImpactMonths(_config: ElectionConfig): number { return 0; }
}

export const electionEligibilityPlugin = new ElectionPlugin();

export { ElectionPlugin };
