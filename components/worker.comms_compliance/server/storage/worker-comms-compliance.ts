import { defineStorage } from "../../../../server/storage/registry";
import { sql } from "drizzle-orm";
import { getClient } from "../../../../server/storage/transaction-context";
import { buildWorkerPopulationCondition } from "../../../../server/storage/workers";
import { isComponentEnabledSync } from "../../../../server/services/component/cache";
import type { ComplianceView, WorkerCommsCounts, WorkerCommsDefinition, WorkerCommsOptions, WorkerCommsReport } from "@shared/worker-comms-compliance";
import { alterHooks } from "../../../../shared/alter";
import { currentReferenceMonth, prepareWorkerCommsPopulation, workerCommsOptionsHook, WorkerCommsError } from "../../../../server/services/worker-comms-extensions";

export function qualifyingCommPredicate(definition: WorkerCommsDefinition) {
  // All restrictions refer to ONE communication, not separate per-condition EXISTS.
  return sql`cm.contact_id = c.id
    AND EXISTS (SELECT 1 FROM comm_tags ct WHERE ct.comm_id = cm.id AND ct.comm_tag_id = ${definition.commTagId})
    AND cm.status IN (${sql.join(definition.statuses.map(status => sql`${status}`), sql`, `)})
    ${definition.medium ? sql`AND cm.medium = ${definition.medium}` : sql``}
    ${definition.sentFrom ? sql`AND cm.sent >= ${definition.sentFrom}::date` : sql``}
    ${definition.sentThrough ? sql`AND cm.sent < (${definition.sentThrough}::date + INTERVAL '1 day')` : sql``}`;
}

export function compliancePopulationCte(definition: WorkerCommsDefinition, referenceMonth = currentReferenceMonth()) {
  const p = definition.population;
  // Retained definition vocabulary only: source removal cannot erase this
  // refusal, or an old restriction would silently become an unrestricted report.
  const retainedBenefitIds: unknown = Reflect.get(p, "benefitIds");
  // Refuse a saved restriction whose component is now unavailable: never broaden.
  for (const [component, selected] of [
    ["trust.benefits", retainedBenefitIds !== undefined && (!Array.isArray(retainedBenefitIds) || retainedBenefitIds.length > 0)],
    ["bargainingunits", !!p.bargainingUnitId],
  ] as const) {
    if (selected && !isComponentEnabledSync(component)) {
      throw new WorkerCommsError(`This definition requires the ${component} component`, 409);
    }
  }
  const plan = prepareWorkerCommsPopulation(p, referenceMonth);
  // Keep the saved wire field, but only an available contributor may interpret
  // it. A disabled/absent owner must never silently broaden an existing report.
  if (p.representativeId && plan.filterExtensions.representativeId !== p.representativeId) {
    throw new WorkerCommsError("A selected representative is unavailable. Edit the definition before running it.", 409);
  }
  // Opaque saved extension data is never forwarded to the query interpreter.
  const population = buildWorkerPopulationCondition({
    nameIdSearch: p.nameIdSearch, contactSearch: p.contactSearch, memberStatusIds: p.memberStatusIds,
    employerId: p.employerId, employerTypeId: p.employerTypeId,
    bargainingUnitId: p.bargainingUnitId,
    jobTitle: p.jobTitle, hasMultipleEmployers: p.hasMultipleEmployers, contactStatus: p.contactStatus,
    ...plan.filterExtensions,
  }, plan.window);
  return sql`WITH evidence AS (
    SELECT DISTINCT ON (cm.contact_id) cm.contact_id, cm.id, cm.status, cm.medium, cm.sent
    FROM comm cm INNER JOIN contacts c ON c.id = cm.contact_id
    WHERE ${qualifyingCommPredicate(definition)}
    ORDER BY cm.contact_id, cm.sent DESC NULLS LAST, cm.id
  ), population AS (
    SELECT w.id AS "workerId", w.contact_id AS "contactId", w.sirius_id AS "siriusId",
      c.display_name AS name, evidence.id AS "commId", evidence.status, evidence.medium, evidence.sent
    FROM workers w INNER JOIN contacts c ON c.id = w.contact_id
    LEFT JOIN evidence ON evidence.contact_id = c.id
    WHERE 1=1 ${population}
  )`;
}

export function complianceViewPredicate(view: ComplianceView) {
  return view === "with" ? sql`"commId" IS NOT NULL`
    : view === "without" ? sql`"commId" IS NULL` : sql`true`;
}

export function createWorkerCommsComplianceStorage() {
  return {
    async options(): Promise<Omit<WorkerCommsOptions, "canManage" | "canBulk">> {
      const client = getClient();
      const bargainingUnitsEnabled = isComponentEnabledSync("bargainingunits");
      async function lookup(query: ReturnType<typeof sql>) {
        return (await client.execute(query)).rows as { id: string; name: string }[];
      }
      const [tags, memberStatuses, employers, employerTypes, bargainingUnits, extensions] = await Promise.all([
        lookup(sql`SELECT id,name FROM options_comm_tags ORDER BY name,id`),
        lookup(sql`SELECT id,name FROM options_worker_ms ORDER BY name,id`),
        lookup(sql`SELECT id,name FROM employers ORDER BY name,id`),
        lookup(sql`SELECT id,name FROM options_employer_type ORDER BY name,id`),
        bargainingUnitsEnabled ? lookup(sql`SELECT id,name FROM bargaining_units ORDER BY name,id`) : [],
        alterHooks.run(workerCommsOptionsHook, { representatives: [], politicalEnabled: false }, {}),
      ]);
      return { ...extensions, tags, memberStatuses, employers, employerTypes, bargainingUnits,
        bargainingUnitsEnabled };
    },
    async report(definition: WorkerCommsDefinition, view: ComplianceView, page: number, pageSize: number, referenceMonth = currentReferenceMonth()): Promise<WorkerCommsReport> {
      const result = await getClient().execute(sql`${compliancePopulationCte(definition, referenceMonth)},
        filtered AS (SELECT * FROM population WHERE ${complianceViewPredicate(view)}),
        paged AS (SELECT * FROM filtered ORDER BY name,"workerId" LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize})
        SELECT (SELECT count(*)::integer FROM population) AS population,
          (SELECT count(*)::integer FROM population WHERE "commId" IS NOT NULL) AS "with",
          (SELECT count(*)::integer FROM population WHERE "commId" IS NULL) AS "without",
          (SELECT count(*)::integer FROM filtered) AS total,
          COALESCE((SELECT json_agg(paged ORDER BY name,"workerId") FROM paged), '[]'::json) AS rows`);
      const record = result.rows[0] as unknown as WorkerCommsCounts & Pick<WorkerCommsReport, "rows" | "total">;
      return { ...prepareWorkerCommsPopulation(definition.population, referenceMonth).reportExtensions,
        definition, counts: { population: record.population, with: record.with, without: record.without },
        rows: record.rows, total: record.total, page, pageSize, benefitMonth: referenceMonth, referenceMonth };
    },
    async contacts(definition: WorkerCommsDefinition, view: ComplianceView, referenceMonth = currentReferenceMonth()): Promise<string[]> {
      const result = await getClient().execute(sql`${compliancePopulationCte(definition, referenceMonth)}
        SELECT DISTINCT "contactId" FROM population WHERE ${complianceViewPredicate(view)} ORDER BY "contactId"`);
      return result.rows.map(row => String(row.contactId));
    },
  };
}
export type WorkerCommsComplianceStorage = ReturnType<typeof createWorkerCommsComplianceStorage>;

export const workerCommsComplianceStorage = defineStorage({
  name: "workerCommsCompliance",
  build: () => createWorkerCommsComplianceStorage(),
});
