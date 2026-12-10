import { and, sql, type SQL } from "drizzle-orm";
import { wizards } from "@shared/schema";
import type { WizardMutationContext, WizardMutationPolicy } from "../../../../server/storage/wizard-mutation-policy";
import { s1ImportedUpload, carriesS1Provenance, S1_MIGRATED_DELETE_REFUSAL, S1_PROVENANCE_WRITE_REFUSAL } from "../../shared/s1-imported-upload";
import { isBaoProcessAdmitted, BAO_PROCESS_DELETE_REFUSAL, PROCESS_PROTOCOL } from "../../shared/wizard-process-lifecycle";

export const S1_ATTACHMENT_REFUSAL =
  "This file was migrated from S1 and can't be renamed or deleted here. Upload a new file to replace it in the Upload step.";

export function s1WizardAttachmentRefusal(file: { metadata?: unknown } | null | undefined): string | null {
  const metadata = file?.metadata;
  return metadata && typeof metadata === "object" && (metadata as Record<string, unknown>).s1 != null
    ? S1_ATTACHMENT_REFUSAL : null;
}

function noHistory(): SQL {
  return sql`NOT (jsonb_typeof(coalesce(${wizards.data}, 'null'::jsonb)) = 'object' AND (${wizards.data} ? 's1Import' OR ${wizards.data} ? 'historicalEmployerUpload'))`;
}
function notManaged(): SQL {
  return sql`coalesce(${wizards.data} #>> '{progress,process,protocol}', '') <> ${PROCESS_PROTOCOL}`;
}
function notAdmitted(): SQL {
  return sql`coalesce(${wizards.data} #>> '{progress,process,status}', '') = ''
    AND ${notManaged()} AND NOT (coalesce(${wizards.data}, '{}'::jsonb) ? 'processResults')`;
}
function exemptionInputsMutable(): SQL {
  return sql`coalesce(${wizards.data} #>> '{progress,validate,status}', '') <> 'in_progress'
    AND coalesce(${wizards.data} #>> '{progress,process,status}', '') = ''`;
}

function predicate(kind: "monthly" | "exemptions", context: WizardMutationContext): SQL | undefined {
  const conditions: SQL[] = [];
  if (context.operation === "delete" || (context.operation === "update" && context.updates.status === "deleting")) {
    conditions.push(noHistory(), notAdmitted());
  }
  if ((context.operation === "update" && context.updates.data !== undefined) || context.operation === "merge") {
    conditions.push(kind === "monthly" ? notManaged() : exemptionInputsMutable());
  }
  if (context.operation === "progress") {
    if (kind === "monthly" && context.step !== "process") conditions.push(notManaged());
    if (context.start && kind === "exemptions") {
      conditions.push(sql`coalesce(${wizards.data} #>> '{progress,validate,status}', '') <> 'in_progress'
        AND coalesce(${wizards.data} #>> '{progress,process,status}', '') <> 'in_progress'
        AND (${context.step} = 'process' OR coalesce(${wizards.data} #>> '{progress,process,status}', '') = '')`);
    }
    if (context.start && (context.startPolicy === "process-once" || context.patch.protocol === PROCESS_PROTOCOL)) {
      conditions.push(kind === "monthly"
        ? sql`coalesce(${wizards.data} #>> ARRAY['progress', ${context.step}::text, 'status']::text[], '') = ''
            AND NOT (coalesce(${wizards.data}, '{}'::jsonb) ? 'processResults')`
        : sql`false`);
    }
  }
  return conditions.length ? and(...conditions) : undefined;
}

function policy(kind: "monthly" | "exemptions"): WizardMutationPolicy {
  return {
    component: "sitespecific.bao",
    preserveDataKeys: ["s1Import", "historicalEmployerUpload"],
    fileRefusal: s1WizardAttachmentRefusal,
    preserveDataOnNavigate: wizard => kind === "exemptions" ||
      (wizard.data as any)?.progress?.process?.protocol === PROCESS_PROTOCOL,
    predicate: context => predicate(kind, context),
    validateInput(data) {
      if (carriesS1Provenance(data)) {
        throw new Error(S1_PROVENANCE_WRITE_REFUSAL);
      }
    },
    refusal({ wizard, action, request }) {
      if (action === "delete" && s1ImportedUpload(wizard.data)) {
        return S1_MIGRATED_DELETE_REFUSAL;
      }
      if (action === "delete" && isBaoProcessAdmitted(wizard)) return BAO_PROCESS_DELETE_REFUSAL;
      if (action === "dispatch" && kind === "monthly" && request?.method === "POST" &&
          !request.path.endsWith("/navigate") &&
          (wizard.data as any)?.progress?.process?.protocol === PROCESS_PROTOCOL) {
        return "This upload has already entered Process. Its inputs and runs are locked. Do not resubmit; ask an administrator to reconcile any partial posting.";
      }
      return null;
    },
  };
}

export const baoMonthlyMutationPolicy = policy("monthly");
export const baoExemptionsMutationPolicy = policy("exemptions");
