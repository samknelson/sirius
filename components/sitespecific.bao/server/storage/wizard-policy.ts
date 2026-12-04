import { and, sql, type SQL } from "drizzle-orm";
import { wizards } from "@shared/schema";
import type { WizardMutationContext, WizardMutationPolicy } from "../../../../server/storage/wizard-mutation-policy";
import { historicalEmployerUpload, HISTORICAL_UPLOAD_REFUSAL } from "../../shared/historical-employer-upload";
import { isBaoProcessAdmitted, BAO_PROCESS_DELETE_REFUSAL, PROCESS_PROTOCOL } from "../../shared/wizard-process-lifecycle";

function noHistory(): SQL {
  return sql`coalesce(${wizards.data}->'historicalEmployerUpload'->>'kind', '') <> 's1-employer-upload'`;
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
  const conditions: SQL[] = [noHistory()];
  if (context.operation === "delete" || (context.operation === "update" && context.updates.status === "deleting")) {
    conditions.push(notAdmitted());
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
  return and(...conditions);
}

function policy(kind: "monthly" | "exemptions"): WizardMutationPolicy {
  return {
    component: "sitespecific.bao",
    preserveDataOnNavigate: wizard => kind === "exemptions" ||
      (wizard.data as any)?.progress?.process?.protocol === PROCESS_PROTOCOL,
    predicate: context => predicate(kind, context),
    validateInput(data) {
      if (data && typeof data === "object" && "historicalEmployerUpload" in data) {
        throw new Error(HISTORICAL_UPLOAD_REFUSAL);
      }
    },
    refusal({ wizard, action, request }) {
      if (historicalEmployerUpload(wizard.data)) {
        if (action === "record-access" && request?.method === "GET" &&
            (request.path === `/api/wizards/${wizard.id}` || request.path === `/api/wizards/${wizard.id}/files`)) return null;
        return HISTORICAL_UPLOAD_REFUSAL;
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
