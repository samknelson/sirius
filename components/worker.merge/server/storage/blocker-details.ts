/**
 * Builds deterministic, human-readable structured metadata for every blocker
 * emitted by the worker merge inventory. All queries are strictly read-only
 * and tolerate optional-component tables being absent.
 */
import { sql, type SQL } from "drizzle-orm";
import { getClient } from "../../../../server/storage/transaction-context";
import type {
  PolymorphicReference,
  ReferenceRule,
  ReferenceTarget,
} from "./catalog";
import type {
  WorkerMergeBlockerDetail,
  WorkerMergeBlockerField,
  WorkerMergeBlockerRecord,
  WorkerMergeCobraRecord,
  WorkerMergeContactRoleRecord,
  WorkerMergeElectionRecord,
  WorkerMergeRelationRecord,
} from "../../shared/worker-merge";

export interface BlockerSchemaInfo {
  has(table: string, column?: string): Promise<boolean>;
}

export interface BlockerWorkerInfo {
  id: string;
  contact_id: string;
  name: string;
}

export interface BlockerCollisionInput {
  table: string;
  rule: ReferenceRule;
  index: string;
  keptRow: Record<string, any>;
  removedRow: Record<string, any>;
}

function ident(name: string): SQL {
  return sql.raw(`"${name.replace(/"/g, '""')}"`);
}

async function queryRows<T = any>(query: SQL): Promise<T[]> {
  const result: any = await getClient().execute(query);
  return (result.rows ?? result) as T[];
}

function idList(values: string[]): SQL {
  return sql.join(values.map((v) => sql`${v}`), sql`, `);
}

function shortDate(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function workerLink(ruleLink: string | undefined, workerId: string): string {
  return ruleLink ? ruleLink.replace("{id}", workerId) : `/workers/${workerId}`;
}

async function lookupNameById(
  schema: BlockerSchemaInfo,
  table: string,
  id: string | null | undefined,
  nameCol = "name",
): Promise<string | null> {
  if (!id || !(await schema.has(table, nameCol))) return null;
  const [row] = await queryRows<{ v: string | null }>(
    sql`SELECT ${ident(nameCol)}::text AS v FROM ${ident(table)} WHERE id = ${id}`,
  );
  return row?.v ?? null;
}

async function lookupNamesMap(
  schema: BlockerSchemaInfo,
  table: string,
  ids: Array<string | null | undefined>,
  nameCol = "name",
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((v): v is string => typeof v === "string" && v.length > 0))];
  const map = new Map<string, string>();
  if (!unique.length || !(await schema.has(table, nameCol))) return map;
  const found = await queryRows<{ id: string; v: string | null }>(
    sql`SELECT id::text AS id, ${ident(nameCol)}::text AS v FROM ${ident(table)} WHERE id IN (${idList(unique)})`,
  );
  for (const r of found) {
    if (r.v != null) map.set(r.id, r.v);
  }
  return map;
}

async function currentDateYmd(): Promise<string> {
  const [row] = await queryRows<{ d: string }>(sql`SELECT current_date::text AS d`);
  return row?.d ?? new Date().toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Collision blockers
// ---------------------------------------------------------------------------

export async function buildCollisionBlockerDetail(
  c: BlockerCollisionInput,
  keep: BlockerWorkerInfo,
  remove: BlockerWorkerInfo,
  schema: BlockerSchemaInfo,
): Promise<WorkerMergeBlockerDetail> {
  const k = c.keptRow;
  const r = c.removedRow;

  if (c.table === "worker_hours") {
    const employerMap = await lookupNamesMap(schema, "employers", [k.employer_id, r.employer_id]);
    const statusMap = await lookupNamesMap(
      schema,
      "options_employment_status",
      [k.employment_status_id, r.employment_status_id],
    );
    const make = (row: Record<string, any>, side: "keep" | "remove") => {
      const wid = side === "keep" ? keep.id : remove.id;
      return {
        id: String(row.id ?? ""),
        workerId: wid,
        side,
        employerId: String(row.employer_id ?? ""),
        employerName: employerMap.get(String(row.employer_id ?? "")) ?? String(row.employer_id ?? "Unknown employer"),
        year: Number(row.year ?? 0),
        month: Number(row.month ?? 0),
        day: Number(row.day ?? 1),
        hours: row.hours == null ? null : Number(row.hours),
        employmentStatusName: row.employment_status_id ? (statusMap.get(String(row.employment_status_id)) ?? null) : null,
        home: row.home == null ? null : Boolean(row.home),
        jobTitle: row.job_title ? String(row.job_title) : null,
        link: workerLink(c.rule.link, wid),
      };
    };
    return { kind: "hours-collision", keep: make(k, "keep"), remove: make(r, "remove") };
  }

  if (c.table === "worker_msh") {
    const msMap = await lookupNamesMap(schema, "options_worker_ms", [k.ms_id, r.ms_id]);
    const indMap = await lookupNamesMap(schema, "options_industries", [k.industry_id, r.industry_id]);
    const make = (row: Record<string, any>, side: "keep" | "remove") => {
      const wid = side === "keep" ? keep.id : remove.id;
      return {
        id: String(row.id ?? ""),
        workerId: wid,
        side,
        date: shortDate(row.date),
        msName: row.ms_id ? (msMap.get(String(row.ms_id)) ?? String(row.ms_id)) : null,
        industryName: row.industry_id ? (indMap.get(String(row.industry_id)) ?? String(row.industry_id)) : null,
        link: workerLink(c.rule.link, wid),
      };
    };
    return { kind: "msh-collision", keep: make(k, "keep"), remove: make(r, "remove") };
  }

  if (c.table === "worker_tos") {
    const todayYmd = await currentDateYmd();
    const make = (row: Record<string, any>, side: "keep" | "remove") => {
      const wid = side === "keep" ? keep.id : remove.id;
      return {
        id: String(row.id ?? ""),
        workerId: wid,
        side,
        startDate: shortDate(row.start_date),
        endDate: shortDate(row.end_date),
        description: row.description ? String(row.description) : null,
        link: workerLink(c.rule.link, wid),
      };
    };
    return { kind: "tos-collision", todayYmd, keep: make(k, "keep"), remove: make(r, "remove") };
  }

  if (c.table === "worker_skills") {
    const skillMap = await lookupNamesMap(schema, "options_skills", [k.skill_id, r.skill_id]);
    const make = (row: Record<string, any>, side: "keep" | "remove") => {
      const wid = side === "keep" ? keep.id : remove.id;
      const skillId = String(row.skill_id ?? "");
      return {
        id: String(row.id ?? ""),
        workerId: wid,
        side,
        skillId,
        skillName: skillMap.get(skillId) ?? skillId,
        link: workerLink(c.rule.link, wid),
      };
    };
    return { kind: "skills-collision", keep: make(k, "keep"), remove: make(r, "remove") };
  }

  if (c.table === "worker_ratings") {
    const ratingMap = await lookupNamesMap(schema, "options_worker_ratings", [k.rating_id, r.rating_id]);
    const make = (row: Record<string, any>, side: "keep" | "remove") => {
      const wid = side === "keep" ? keep.id : remove.id;
      const ratingId = String(row.rating_id ?? "");
      return {
        id: String(row.id ?? ""),
        workerId: wid,
        side,
        ratingId,
        ratingName: ratingMap.get(ratingId) ?? ratingId,
        value: row.value == null ? null : Number(row.value),
        link: workerLink(c.rule.link, wid),
      };
    };
    return { kind: "ratings-collision", keep: make(k, "keep"), remove: make(r, "remove") };
  }

  if (c.table === "dispatches") {
    const jobIds = [k.job_id, r.job_id].filter((v): v is string => typeof v === "string" && v.length > 0);
    const jobInfo = new Map<string, { title: string | null; employerName: string | null }>();
    if (jobIds.length && (await schema.has("dispatch_jobs"))) {
      const hasEmployers = await schema.has("employers", "name");
      const hasTitle = await schema.has("dispatch_jobs", "title");
      const found = await queryRows<{ id: string; title: string | null; employer_name: string | null }>(sql`
        SELECT j.id::text AS id,
               ${hasTitle ? sql`j.title::text` : sql`NULL::text`} AS title,
               ${hasEmployers ? sql`(SELECT e.name FROM employers e WHERE e.id = j.employer_id)` : sql`NULL::text`} AS employer_name
        FROM ${ident("dispatch_jobs")} j WHERE j.id IN (${idList(jobIds)})`);
      for (const j of found) {
        jobInfo.set(j.id, { title: j.title, employerName: j.employer_name });
      }
    }
    const make = (row: Record<string, any>, side: "keep" | "remove") => {
      const wid = side === "keep" ? keep.id : remove.id;
      const jobId = row.job_id ? String(row.job_id) : null;
      const info = jobId ? jobInfo.get(jobId) : undefined;
      return {
        id: String(row.id ?? ""),
        workerId: wid,
        side,
        jobId,
        jobTitle: info?.title ?? null,
        employerName: info?.employerName ?? null,
        status: String(row.status ?? ""),
        startDate: shortDate(row.start_date),
        endDate: shortDate(row.end_date),
        link: row.id ? `/dispatch/${row.id}` : workerLink(c.rule.link, wid),
      };
    };
    return { kind: "dispatch-collision", keep: make(k, "keep"), remove: make(r, "remove") };
  }

  return buildReadOnlyCollisionDetail(c, keep, remove, schema);
}

export async function buildReadOnlyCollisionDetail(
  c: BlockerCollisionInput,
  keep: BlockerWorkerInfo,
  remove: BlockerWorkerInfo,
  schema: BlockerSchemaInfo,
  extraNote?: string,
): Promise<WorkerMergeBlockerDetail> {
  const k = c.keptRow;
  const r = c.removedRow;
  const employerMap = await lookupNamesMap(schema, "employers", [k.employer_id, r.employer_id]);
  const benefitMap = await lookupNamesMap(schema, "trust_benefits", [k.benefit_id, r.benefit_id]);

  const toRecord = (row: Record<string, any>, side: "keep" | "remove"): WorkerMergeBlockerRecord => {
    const wid = side === "keep" ? keep.id : remove.id;
    const fields: WorkerMergeBlockerField[] = [];
    if (row.year != null && row.month != null) {
      const dayPart = row.day != null ? ` (day ${row.day})` : "";
      fields.push({ label: "Period", value: `${row.month}/${row.year}${dayPart}` });
    } else if (row.year != null) {
      fields.push({ label: "Year", value: String(row.year) });
    }
    if (row.date != null) fields.push({ label: "Date", value: shortDate(row.date) ?? String(row.date) });
    if (row.work_month_ymd != null) fields.push({ label: "Month", value: shortDate(row.work_month_ymd) ?? String(row.work_month_ymd) });
    if (row.employer_id) {
      fields.push({ label: "Employer", value: employerMap.get(String(row.employer_id)) ?? String(row.employer_id) });
    }
    if (row.benefit_id) {
      fields.push({ label: "Benefit", value: benefitMap.get(String(row.benefit_id)) ?? String(row.benefit_id) });
    }
    if (row.hours != null) fields.push({ label: "Hours", value: String(row.hours) });
    if (row.status != null) fields.push({ label: "Status", value: String(row.status) });
    if (row.event_type != null) fields.push({ label: "Event", value: String(row.event_type) });
    if (row.amount != null) fields.push({ label: "Amount", value: String(row.amount) });
    if (side === "remove" && extraNote) fields.push({ label: "Note", value: extraNote });
    return {
      id: String(row.id ?? ""),
      side,
      title: c.rule.label,
      fields,
      link: workerLink(c.rule.link, wid),
    };
  };

  return {
    kind: "read-only-collision",
    keep: toRecord(k, "keep"),
    remove: toRecord(r, "remove"),
  };
}

// ---------------------------------------------------------------------------
// Active benefit election conflict blocker
// ---------------------------------------------------------------------------

export async function buildElectionConflictDetail(
  kept: { id: string; worker_id: string; employer_id?: string | null; enrollment_type?: string | null; benefit_ids: string[] | null; start_ymd: string; end_ymd: string | null },
  removed: { id: string; worker_id: string; employer_id?: string | null; enrollment_type?: string | null; benefit_ids: string[] | null; start_ymd: string; end_ymd: string | null },
  sharedBenefitIds: string[],
  benefitNames: Map<string, string>,
  employerNames: Map<string, string>,
  todayYmd: string,
): Promise<WorkerMergeBlockerDetail> {
  const sharedSet = new Set(sharedBenefitIds);
  const toRecord = (
    e: typeof kept,
    side: "keep" | "remove",
  ): WorkerMergeElectionRecord => ({
    id: e.id,
    workerId: e.worker_id,
    side,
    employerName: e.employer_id ? (employerNames.get(e.employer_id) ?? null) : null,
    startYmd: e.start_ymd,
    endYmd: e.end_ymd,
    enrollmentType: e.enrollment_type ?? null,
    benefits: (e.benefit_ids ?? []).map((id) => ({
      id,
      name: benefitNames.get(id) ?? id,
      conflicting: sharedSet.has(id),
    })),
    link: `/workers/${e.worker_id}/elections/list`,
  });

  return {
    kind: "active-election-conflict",
    todayYmd,
    sharedBenefitIds,
    sharedBenefitNames: sharedBenefitIds.map((id) => benefitNames.get(id) ?? id),
    keep: toRecord(kept, "keep"),
    remove: toRecord(removed, "remove"),
  };
}

// ---------------------------------------------------------------------------
// Cross-worker relation & COBRA blockers
// ---------------------------------------------------------------------------

export async function buildSelfRelationDetail(
  keep: BlockerWorkerInfo,
  remove: BlockerWorkerInfo,
  schema: BlockerSchemaInfo,
): Promise<WorkerMergeBlockerDetail> {
  const hasStart = await schema.has("worker_relations", "start_ymd");
  const hasEnd = await schema.has("worker_relations", "end_ymd");
  const hasRelType = await schema.has("worker_relations", "relation_type");
  const found = await queryRows<{
    id: string;
    worker_1: string;
    worker_2: string;
    relation_type: string | null;
    start_ymd: string | null;
    end_ymd: string | null;
  }>(sql`
    SELECT id::text AS id, worker_1::text AS worker_1, worker_2::text AS worker_2,
           ${hasRelType ? sql`relation_type::text` : sql`NULL::text`} AS relation_type,
           ${hasStart ? sql`start_ymd::text` : sql`NULL::text`} AS start_ymd,
           ${hasEnd ? sql`end_ymd::text` : sql`NULL::text`} AS end_ymd
    FROM ${ident("worker_relations")}
    WHERE (worker_1 = ${keep.id} AND worker_2 = ${remove.id})
       OR (worker_1 = ${remove.id} AND worker_2 = ${keep.id})
    ORDER BY id`);

  const typeMap = await lookupNamesMap(
    schema,
    "options_worker_relation_type",
    found.map((r) => r.relation_type),
  );
  const nameOf = (id: string) => (id === keep.id ? keep.name : id === remove.id ? remove.name : id);

  const records: WorkerMergeRelationRecord[] = found.map((r) => ({
    id: r.id,
    worker1Id: r.worker_1,
    worker1Name: nameOf(r.worker_1),
    worker2Id: r.worker_2,
    worker2Name: nameOf(r.worker_2),
    relationTypeName: r.relation_type ? (typeMap.get(r.relation_type) ?? r.relation_type) : null,
    startYmd: shortDate(r.start_ymd),
    endYmd: shortDate(r.end_ymd),
    link: `/workers/${keep.id}/relations`,
  }));

  return { kind: "self-relation", records };
}

export async function buildSelfCobraDetail(
  keep: BlockerWorkerInfo,
  remove: BlockerWorkerInfo,
  schema: BlockerSchemaInfo,
): Promise<WorkerMergeBlockerDetail> {
  const hasStatus = await schema.has("sitespecific_bao_cobra_cases", "status_id");
  const hasEff = await schema.has("sitespecific_bao_cobra_cases", "cobra_effective_ymd");
  const hasSource = await schema.has("sitespecific_bao_cobra_cases", "source");
  const found = await queryRows<{
    id: string;
    covered_person_worker_id: string;
    subscriber_worker_id: string;
    status_id: string | null;
    cobra_effective_ymd: string | null;
    source: string | null;
  }>(sql`
    SELECT id::text AS id,
           covered_person_worker_id::text AS covered_person_worker_id,
           subscriber_worker_id::text AS subscriber_worker_id,
           ${hasStatus ? sql`status_id::text` : sql`NULL::text`} AS status_id,
           ${hasEff ? sql`cobra_effective_ymd::text` : sql`NULL::text`} AS cobra_effective_ymd,
           ${hasSource ? sql`source::text` : sql`NULL::text`} AS source
    FROM ${ident("sitespecific_bao_cobra_cases")}
    WHERE (covered_person_worker_id = ${keep.id} AND subscriber_worker_id = ${remove.id})
       OR (covered_person_worker_id = ${remove.id} AND subscriber_worker_id = ${keep.id})
    ORDER BY id`);

  const statusMap = await lookupNamesMap(
    schema,
    "options_bao_cobra_status",
    found.map((r) => r.status_id),
  );
  const nameOf = (id: string) => (id === keep.id ? keep.name : id === remove.id ? remove.name : id);

  const records: WorkerMergeCobraRecord[] = found.map((r) => ({
    id: r.id,
    coveredPersonWorkerId: r.covered_person_worker_id,
    coveredPersonName: nameOf(r.covered_person_worker_id),
    subscriberWorkerId: r.subscriber_worker_id,
    subscriberName: nameOf(r.subscriber_worker_id),
    statusName: r.status_id ? (statusMap.get(r.status_id) ?? r.status_id) : null,
    cobraEffectiveYmd: shortDate(r.cobra_effective_ymd),
    source: r.source,
    link: `/cobra/cases/${r.id}`,
  }));

  return { kind: "self-cobra", records };
}

// ---------------------------------------------------------------------------
// Blocked FK & Polymorphic references
// ---------------------------------------------------------------------------

export async function buildBlockedFkDetail(
  table: string,
  column: string,
  target: ReferenceTarget,
  rule: ReferenceRule,
  remove: BlockerWorkerInfo,
  schema: BlockerSchemaInfo,
): Promise<WorkerMergeBlockerDetail> {
  const removeValue = target === "worker" ? remove.id : remove.contact_id;

  if (table === "employer_contacts") {
    const hasPos = await schema.has("employer_contacts", "position");
    const hasType = await schema.has("employer_contacts", "contact_type_id");
    const found = await queryRows<{
      id: string;
      employer_id: string | null;
      contact_type_id: string | null;
      position: string | null;
    }>(sql`
      SELECT id::text AS id, employer_id::text AS employer_id,
             ${hasType ? sql`contact_type_id::text` : sql`NULL::text`} AS contact_type_id,
             ${hasPos ? sql`position::text` : sql`NULL::text`} AS position
      FROM employer_contacts WHERE contact_id = ${removeValue} ORDER BY id`);
    const empMap = await lookupNamesMap(schema, "employers", found.map((r) => r.employer_id));
    const typeMap = await lookupNamesMap(schema, "options_employer_contact_type", found.map((r) => r.contact_type_id));
    const records: WorkerMergeContactRoleRecord[] = found.map((r) => ({
      id: r.id,
      organizationId: r.employer_id,
      organizationName: (r.employer_id && empMap.get(r.employer_id)) || r.employer_id || "Unknown employer",
      contactTypeName: r.contact_type_id ? (typeMap.get(r.contact_type_id) ?? null) : null,
      position: r.position,
      link: `/employer-contacts/${r.id}`,
    }));
    return { kind: "employer-contact-role", records };
  }

  if (table === "trust_provider_contacts") {
    const hasPos = await schema.has("trust_provider_contacts", "position");
    const hasType = await schema.has("trust_provider_contacts", "contact_type_id");
    const found = await queryRows<{
      id: string;
      provider_id: string | null;
      contact_type_id: string | null;
      position: string | null;
    }>(sql`
      SELECT id::text AS id, provider_id::text AS provider_id,
             ${hasType ? sql`contact_type_id::text` : sql`NULL::text`} AS contact_type_id,
             ${hasPos ? sql`position::text` : sql`NULL::text`} AS position
      FROM ${ident("trust_provider_contacts")} WHERE contact_id = ${removeValue} ORDER BY id`);
    const provMap = await lookupNamesMap(schema, "trust_providers", found.map((r) => r.provider_id));
    const typeMap = await lookupNamesMap(schema, "options_trust_provider_type", found.map((r) => r.contact_type_id));
    const records: WorkerMergeContactRoleRecord[] = found.map((r) => ({
      id: r.id,
      organizationId: r.provider_id,
      organizationName: (r.provider_id && provMap.get(r.provider_id)) || r.provider_id || "Unknown provider",
      contactTypeName: r.contact_type_id ? (typeMap.get(r.contact_type_id) ?? null) : null,
      position: r.position,
      link: `/trust-provider-contacts/${r.id}`,
    }));
    return { kind: "provider-contact-role", records };
  }

  if (table === "ledger_payments") {
    const hasAmount = await schema.has("ledger_payments", "amount");
    const hasStatus = await schema.has("ledger_payments", "status");
    const hasCreated = await schema.has("ledger_payments", "date_created");
    const found = await queryRows<{ id: string; amount: string | null; status: string | null; date_created: string | null }>(sql`
      SELECT id::text AS id,
             ${hasAmount ? sql`amount::text` : sql`NULL::text`} AS amount,
             ${hasStatus ? sql`status::text` : sql`NULL::text`} AS status,
             ${hasCreated ? sql`date_created::text` : sql`NULL::text`} AS date_created
      FROM ledger_payments WHERE ${ident(column)} = ${removeValue} ORDER BY id LIMIT 25`);
    const records: WorkerMergeBlockerRecord[] = found.map((r) => ({
      id: r.id,
      side: "remove",
      title: `Payment ${r.id.slice(0, 8)}`,
      fields: [
        ...(r.amount != null ? [{ label: "Amount", value: `$${r.amount}` }] : []),
        ...(r.status ? [{ label: "Status", value: r.status }] : []),
        ...(r.date_created ? [{ label: "Date", value: shortDate(r.date_created) ?? r.date_created }] : []),
      ],
      link: `/ledger/payment/${r.id}`,
    }));
    return {
      kind: "read-only-records",
      records,
      actionLink: { href: `/workers/${remove.id}/ledger/accounts`, label: `Open ${remove.name}'s ledger` },
    };
  }

  if (table === "dispatch_job_employer_contacts") {
    const hasJobId = await schema.has("dispatch_job_employer_contacts", "job_id");
    const found = await queryRows<{ id: string; job_id: string | null }>(sql`
      SELECT id::text AS id, ${hasJobId ? sql`job_id::text` : sql`NULL::text`} AS job_id
      FROM ${ident("dispatch_job_employer_contacts")} WHERE ${ident(column)} = ${removeValue} ORDER BY id LIMIT 25`);
    const jobMap = await lookupNamesMap(schema, "dispatch_jobs", found.map((r) => r.job_id), "title");
    const records: WorkerMergeBlockerRecord[] = found.map((r) => ({
      id: r.id,
      side: "remove",
      title: (r.job_id && jobMap.get(r.job_id)) || `Dispatch job ${r.job_id?.slice(0, 8) ?? ""}`,
      fields: [],
      link: r.job_id ? `/dispatch/job/${r.job_id}/employer_contacts` : null,
    }));
    return { kind: "read-only-records", records };
  }

  if (table === "facilities") {
    const hasName = await schema.has("facilities", "name");
    const found = await queryRows<{ id: string; name: string | null }>(sql`
      SELECT id::text AS id, ${hasName ? sql`name::text` : sql`NULL::text`} AS name
      FROM ${ident("facilities")} WHERE ${ident(column)} = ${removeValue} ORDER BY id LIMIT 25`);
    return {
      kind: "read-only-records",
      records: found.map((r) => ({
        id: r.id,
        side: "remove",
        title: r.name ?? `Facility ${r.id.slice(0, 8)}`,
        fields: [],
        link: "/facilities",
      })),
      actionLink: { href: "/facilities", label: "Open facilities" },
    };
  }

  // Generic read-only FK fallback
  const hasId = await schema.has(table, "id");
  const found = hasId
    ? await queryRows<{ id: string }>(sql`SELECT id::text AS id FROM ${ident(table)} WHERE ${ident(column)} = ${removeValue} ORDER BY id LIMIT 25`)
    : [];
  return {
    kind: "read-only-records",
    records: found.map((r) => ({
      id: r.id,
      side: "remove",
      title: `${rule.label} (${r.id.slice(0, 8)})`,
      fields: [],
      link: workerLink(rule.link, remove.id),
    })),
    actionLink: { href: workerLink(rule.link, remove.id), label: `Open ${remove.name}` },
  };
}

export async function buildBlockedPolyDetail(
  ref: PolymorphicReference,
  target: ReferenceTarget,
  remove: BlockerWorkerInfo,
  schema: BlockerSchemaInfo,
): Promise<WorkerMergeBlockerDetail> {
  const removeValue = target === "worker" ? remove.id : remove.contact_id;

  if (ref.table === "ledger_ea") {
    const hasAccounts = await schema.has("ledger_accounts", "name");
    const hasLedger = await schema.has("ledger", "ea_id");
    const found = await queryRows<{ id: string; account_name: string | null; n: number; bal: string }>(sql`
      SELECT ea.id::text AS id,
             ${hasAccounts ? sql`(SELECT a.name FROM ledger_accounts a WHERE a.id = ea.account_id)` : sql`NULL::text`} AS account_name,
             ${hasLedger ? sql`(SELECT count(*)::int FROM ledger l WHERE l.ea_id = ea.id)` : sql`0`} AS n,
             ${hasLedger ? sql`(SELECT coalesce(sum(l.amount), 0)::numeric(14,2)::text FROM ledger l WHERE l.ea_id = ea.id)` : sql`'0.00'`} AS bal
      FROM ledger_ea ea WHERE ea.${ident(ref.column)} = ${removeValue} ORDER BY ea.id`);
    return {
      kind: "read-only-records",
      records: found.map((r) => ({
        id: r.id,
        side: "remove",
        title: r.account_name ?? "Ledger account",
        fields: [
          { label: "Balance", value: `$${r.bal}` },
          { label: "Entries", value: String(r.n) },
        ],
        link: `/workers/${remove.id}/ledger/accounts`,
      })),
      actionLink: { href: `/workers/${remove.id}/ledger/accounts`, label: `Open ${remove.name}'s ledger accounts` },
    };
  }

  if (ref.table === "ledger_paymentmethods" || ref.table === "ledger_gateway_customers") {
    const hasId = await schema.has(ref.table, "id");
    const hasType = await schema.has(ref.table, "payment_type");
    const hasEntityType = await schema.has(ref.table, "entity_type");
    const found = hasId
      ? await queryRows<{ id: string; payment_type: string | null; entity_type: string | null }>(sql`
          SELECT id::text AS id,
                 ${hasType ? sql`payment_type::text` : sql`NULL::text`} AS payment_type,
                 ${hasEntityType ? sql`entity_type::text` : sql`NULL::text`} AS entity_type
          FROM ${ident(ref.table)} WHERE ${ident(ref.column)} = ${removeValue} ORDER BY id LIMIT 25`)
      : [];
    return {
      kind: "read-only-records",
      records: found.map((r) => ({
        id: r.id,
        side: "remove",
        title: ref.label,
        fields: [
          ...(r.payment_type ? [{ label: "Type", value: r.payment_type }] : []),
          ...(r.entity_type ? [{ label: "Owner type", value: r.entity_type }] : []),
          { label: "Record ID", value: r.id.slice(0, 8) },
        ],
        link: `/workers/${remove.id}/ledger/payment-methods`,
      })),
      actionLink: { href: `/workers/${remove.id}/ledger/payment-methods`, label: `Open ${remove.name}'s payment methods` },
    };
  }

  return {
    kind: "read-only-records",
    records: [],
    actionLink: { href: workerLink(ref.link, remove.id), label: `Open ${remove.name}` },
  };
}

export async function lookupElectionEmployerNames(
  schema: BlockerSchemaInfo,
  ids: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  return lookupNamesMap(schema, "employers", ids);
}

export { lookupNameById };
