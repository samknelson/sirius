/**
 * S1 COBRA elections → migrated BAO COBRA cases (Dec 2026 ruling). S1 has no
 * case records, but COBRA payment status, eligibility and imported S1 history
 * attribution all hang off a case. One `migrated` case per S1 COBRA election.
 *
 * Shape (migration conventions, flagged in `data`):
 * - covered person = subscriber = the election's worker, relationship self;
 * - cobraEffectiveYmd = election start; electionMadeYmd = election start
 *   (S1 records no election date; many paths need one);
 * - maxPeriodYmd = election end (null while open); offer, last-day-to-elect
 *   and initial payment deadline stay null (S1 had none);
 * - status "Enrolled" while open, "Closed" once the election ended. S1 wins
 *   only on open/closed: the nightly lifecycle scan owns finer statuses.
 * A case that is open or overlaps the election window blocks creation, and
 * blocks an S1 correction that would reopen/extend/move a migrated case into
 * it (a finding for staff, never a guess; storage re-checks under the lock). Migrated cases whose election left
 * the S1 COBRA set are deleted.
 *
 * Pure planning lives here; the run loop applies the plan.
 */
import { sql } from "drizzle-orm";
import { db } from "../../../../../server/storage/db";
import { storage } from "../../../../../server/storage/database";
import { s1Elections } from "../../../server/plugins/system/oneoff/plugins/s1-migration/elections";
import type { InsertBaoCobraCase } from "../../../../sitespecific.bao/shared/schema/sitespecific/bao/schema";
import { emptySummary, type SyncFinding, type SyncSummary } from "./sync";

export const COBRA_CASES_LOADER = "s1-cobra-cases";
export const COBRA_CASE_CONFLICT = "cobra_case_conflict";
export const COBRA_MASS_DELETE_MIN = 25;
export const COBRA_MASS_DELETE_RATIO = 0.1;

export type CobraSyncPhase =
  | "status options"
  | "read elections"
  | "read cases"
  | "apply plan"
  | "verify";

export type CobraDeleteGuardResult =
  | { ok: true; limit: number }
  | { ok: false; code: string; reason: "empty_elections" | "mass_delete"; limit: number };

/** Maximum planned deletes allowed without `--allow-mass-delete`. */
export function cobraMassDeleteLimit(migratedCount: number): number {
  return Math.max(COBRA_MASS_DELETE_MIN, Math.floor(migratedCount * COBRA_MASS_DELETE_RATIO));
}

/**
 * Guard against accidental mass deletion of migrated COBRA cases:
 * - Zero S1 COBRA elections with existing migrated cases ALWAYS refuses
 *   (even in dry run or with `--allow-mass-delete`).
 * - Planned deletes above `max(10% of migrated cases, 25)` refuse unless
 *   `--allow-mass-delete` is supplied.
 */
export function checkCobraDeleteGuard(opts: {
  electionsCount: number;
  migratedCount: number;
  plannedDeletes: number;
  allowMassDelete?: boolean;
}): CobraDeleteGuardResult {
  const limit = cobraMassDeleteLimit(opts.migratedCount);
  if (opts.electionsCount === 0 && opts.migratedCount > 0) {
    return {
      ok: false,
      reason: "empty_elections",
      limit,
      code: `cobra_empty_elections_refused:migrated=${opts.migratedCount},planned=0`,
    };
  }
  if (opts.plannedDeletes > limit && !opts.allowMassDelete) {
    return {
      ok: false,
      reason: "mass_delete",
      limit,
      code: `cobra_mass_delete_refused:planned=${opts.plannedDeletes},migrated=${opts.migratedCount},limit=${limit}`,
    };
  }
  return { ok: true, limit };
}

export interface S1CobraElection {
  id: string;
  workerId: string;
  startYmd: string;
  endYmd: string | null;
  s1Nid: number;
  cobraCaseId: string | null;
}

export interface ExistingCobraCase {
  id: string;
  source: string;
  coveredPersonWorkerId: string;
  subscriberWorkerId: string;
  relationship: string | null;
  cobraEffectiveYmd: string;
  electionMadeYmd: string | null;
  maxPeriodYmd: string | null;
  offerYmd: string | null;
  lastDayToElectYmd: string | null;
  initialPaymentDeadlineYmd: string | null;
  statusClosed: boolean;
  data: Record<string, unknown> | null;
}

export interface MigratedCaseFields {
  coveredPersonWorkerId: string;
  subscriberWorkerId: string;
  relationship: string;
  cobraEffectiveYmd: string;
  electionMadeYmd: string;
  maxPeriodYmd: string | null;
  offerYmd: null;
  lastDayToElectYmd: null;
  initialPaymentDeadlineYmd: null;
  data: Record<string, unknown>;
}

export type CobraCaseAction =
  | { kind: "create"; electionId: string; fields: MigratedCaseFields; closed: boolean }
  | { kind: "update"; caseId: string; electionId: string; changes: Partial<MigratedCaseFields>; closed: boolean | null }
  | { kind: "link"; electionId: string; caseId: string }
  | { kind: "delete"; caseId: string; unlinkElectionId: string | null }
  | { kind: "unchanged"; caseId: string }
  | { kind: "conflict"; electionId: string; s1Nid: number; reason: string };

const OPEN_END = "9999-12-31";
const overlaps = (aStart: string, aEnd: string | null, bStart: string, bEnd: string | null) =>
  aStart <= (bEnd ?? OPEN_END) && bStart <= (aEnd ?? OPEN_END);

export function desiredCaseFields(e: S1CobraElection): MigratedCaseFields {
  return {
    coveredPersonWorkerId: e.workerId,
    subscriberWorkerId: e.workerId,
    relationship: "self",
    cobraEffectiveYmd: e.startYmd,
    electionMadeYmd: e.startYmd,
    maxPeriodYmd: e.endYmd,
    offerYmd: null,
    lastDayToElectYmd: null,
    initialPaymentDeadlineYmd: null,
    data: {
      source: "s1-migration",
      s1ElectionId: e.id,
      s1Nid: e.s1Nid,
      // S1 records no election date: the effective date stands in for it.
      electionMadeYmdConvention: "cobra-effective-date",
    },
  };
}

export const electionClosed = (e: S1CobraElection, todayYmd: string) =>
  e.endYmd != null && e.endYmd < todayYmd;

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a, Object.keys((a ?? {}) as object).sort()) ===
  JSON.stringify(b, Object.keys((b ?? {}) as object).sort());

/** Plan the reconcile. Elections are processed in a stable order so a
 * conflict between two S1 elections always blocks the later one. */
export function planCobraCases(
  elections: readonly S1CobraElection[],
  cases: readonly ExistingCobraCase[],
  todayYmd: string,
): CobraCaseAction[] {
  const actions: CobraCaseAction[] = [];
  const byId = new Map(cases.map((c) => [c.id, c]));
  const migratedByElection = new Map<string, ExistingCobraCase>();
  for (const c of cases) {
    const electionId = c.source === "migrated" ? c.data?.s1ElectionId : null;
    if (typeof electionId === "string") migratedByElection.set(electionId, c);
  }
  const electionIds = new Set(elections.map((e) => e.id));
  // Windows already claimed (existing cases + creations planned this run).
  const claimed: Array<{ worker: string; start: string; end: string | null; open: boolean; owner: string }> =
    cases.map((c) => ({
      worker: c.coveredPersonWorkerId, start: c.cobraEffectiveYmd, end: c.maxPeriodYmd,
      open: !c.statusClosed, owner: c.id,
    }));

  const ordered = [...elections].sort((a, b) =>
    a.startYmd < b.startYmd ? -1 : a.startYmd > b.startYmd ? 1 : a.s1Nid - b.s1Nid);
  for (const e of ordered) {
    const linked = e.cobraCaseId ? byId.get(e.cobraCaseId) : undefined;
    if (linked && linked.source !== "migrated") {
      actions.push({ kind: "conflict", electionId: e.id, s1Nid: e.s1Nid, reason: "election_linked_to_native_case" });
      continue;
    }
    const want = desiredCaseFields(e);
    const closed = electionClosed(e, todayYmd);
    const existing = migratedByElection.get(e.id);
    if (existing) {
      const changes: Partial<MigratedCaseFields> = {};
      for (const key of Object.keys(want) as Array<keyof MigratedCaseFields>) {
        if (key === "data") {
          if (!sameJson(existing.data, want.data)) changes.data = want.data;
        } else if ((existing[key] ?? null) !== want[key]) {
          (changes as Record<string, unknown>)[key] = want[key];
        }
      }
      const statusChange = existing.statusClosed !== closed ? closed : null;
      // An S1 correction (reopen, extension, other worker) must not move a
      // migrated case into another case's window: same refusal as creation.
      const reshaped = statusChange === false || changes.cobraEffectiveYmd !== undefined ||
        changes.maxPeriodYmd !== undefined || changes.coveredPersonWorkerId !== undefined;
      if (reshaped && claimed.some((c) => c.owner !== existing.id && c.worker === e.workerId &&
        ((c.open && !closed) || overlaps(c.start, c.end, e.startYmd, e.endYmd)))) {
        actions.push({ kind: "conflict", electionId: e.id, s1Nid: e.s1Nid, reason: "update_conflicts_with_case" });
        if (e.cobraCaseId !== existing.id) actions.push({ kind: "link", electionId: e.id, caseId: existing.id });
        continue;
      }
      const own = claimed.find((c) => c.owner === existing.id);
      if (own) Object.assign(own, { worker: e.workerId, start: e.startYmd, end: e.endYmd, open: !closed });
      if (Object.keys(changes).length || statusChange !== null) {
        actions.push({ kind: "update", caseId: existing.id, electionId: e.id, changes, closed: statusChange });
      } else {
        actions.push({ kind: "unchanged", caseId: existing.id });
      }
      if (e.cobraCaseId !== existing.id) actions.push({ kind: "link", electionId: e.id, caseId: existing.id });
      continue;
    }
    const blocked = claimed.some((c) => c.worker === e.workerId &&
      ((c.open && !closed) || overlaps(c.start, c.end, e.startYmd, e.endYmd)));
    if (blocked) {
      actions.push({ kind: "conflict", electionId: e.id, s1Nid: e.s1Nid, reason: "overlapping_case" });
      continue;
    }
    claimed.push({ worker: e.workerId, start: e.startYmd, end: e.endYmd, open: !closed, owner: e.id });
    actions.push({ kind: "create", electionId: e.id, fields: want, closed });
  }
  // Empty-input guard: never plan deletes when zero S1 COBRA elections exist
  // alongside existing migrated cases.
  if (elections.length > 0) {
    for (const [electionId, c] of migratedByElection) {
      if (electionIds.has(electionId)) continue;
      actions.push({ kind: "delete", caseId: c.id, unlinkElectionId: electionId });
    }
  }
  return actions;
}

// ---------------------------------------------------------------------------
// Run loop
// ---------------------------------------------------------------------------

async function readElections(): Promise<S1CobraElection[]> {
  const res = (await db.execute(sql`
    SELECT id, worker_id, start_ymd::text AS start_ymd, end_ymd::text AS end_ymd,
           (data->>'s1Nid')::int AS s1_nid, NULLIF(data->>'cobraCaseId', '') AS cobra_case_id
      FROM worker_trust_elections
     WHERE enrollment_type = 'cobra' AND data->>'source' = 's1-migration'
  `)) as unknown as { rows: Array<{ id: string; worker_id: string; start_ymd: string; end_ymd: string | null; s1_nid: number; cobra_case_id: string | null }> };
  return res.rows.map((r) => ({
    id: r.id, workerId: r.worker_id, startYmd: r.start_ymd, endYmd: r.end_ymd,
    s1Nid: Number(r.s1_nid), cobraCaseId: r.cobra_case_id,
  }));
}

async function readCases(): Promise<ExistingCobraCase[]> {
  const res = (await db.execute(sql`
    SELECT c.id, c.source, c.covered_person_worker_id, c.subscriber_worker_id, c.relationship,
           c.cobra_effective_ymd::text AS cobra_effective_ymd, c.election_made_ymd::text AS election_made_ymd,
           c.max_period_ymd::text AS max_period_ymd, c.offer_ymd::text AS offer_ymd,
           c.last_day_to_elect_ymd::text AS last_day_to_elect_ymd,
           c.initial_payment_deadline_ymd::text AS initial_payment_deadline_ymd,
           COALESCE(s.closed, false) AS closed, c.data
      FROM sitespecific_bao_cobra_cases c
      LEFT JOIN options_bao_cobra_status s ON s.id = c.status_id
  `)) as unknown as { rows: Array<Record<string, any>> };
  return res.rows.map((r) => ({
    id: r.id, source: r.source, coveredPersonWorkerId: r.covered_person_worker_id,
    subscriberWorkerId: r.subscriber_worker_id, relationship: r.relationship,
    cobraEffectiveYmd: r.cobra_effective_ymd, electionMadeYmd: r.election_made_ymd,
    maxPeriodYmd: r.max_period_ymd, offerYmd: r.offer_ymd, lastDayToElectYmd: r.last_day_to_elect_ymd,
    initialPaymentDeadlineYmd: r.initial_payment_deadline_ymd, statusClosed: r.closed === true,
    data: typeof r.data === "string" ? JSON.parse(r.data) : r.data ?? null,
  }));
}

async function resolveStatuses(): Promise<{ open: string; closed: string }> {
  const res = (await db.execute(sql`SELECT id, name, closed FROM options_bao_cobra_status`)) as unknown as {
    rows: Array<{ id: string; name: string; closed: boolean }>;
  };
  const pick = (name: string, closed: boolean) => {
    const hits = res.rows.filter((s) => s.name.trim().toLowerCase() === name && s.closed === closed);
    if (hits.length !== 1) throw new Error(`cobra_status_unresolved:${name}`);
    return hits[0].id;
  };
  return { open: pick("enrolled", false), closed: pick("closed", true) };
}

export function localTodayYmd(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export async function syncCobraCases(opts: {
  dryRun: boolean;
  todayYmd?: string;
  allowMassDelete?: boolean;
  onPhase?: (phase: CobraSyncPhase) => void;
}): Promise<{
  summary: SyncSummary;
  findings: SyncFinding[];
  verifyFailures: number;
  detail: Record<string, unknown>;
}> {
  if (!(await storage.baoCobraCases.tableExists())) throw new Error("cobra_cases_table_missing");
  const todayYmd = opts.todayYmd ?? localTodayYmd();
  opts.onPhase?.("status options");
  const statuses = await resolveStatuses();
  opts.onPhase?.("read elections");
  const elections = await readElections();
  opts.onPhase?.("read cases");
  const cases = await readCases();
  opts.onPhase?.("apply plan");
  const actions = planCobraCases(elections, cases, todayYmd);
  const migratedCases = cases.filter((c) => c.source === "migrated").length;
  const plannedDeletes = actions.filter((a) => a.kind === "delete").length;
  const deleteGuard = checkCobraDeleteGuard({
    electionsCount: elections.length,
    migratedCount: migratedCases,
    plannedDeletes,
    allowMassDelete: opts.allowMassDelete,
  });
  if (!deleteGuard.ok) throw new Error(deleteGuard.code);
  const summary = emptySummary();
  const findings: SyncFinding[] = [];
  const conflictReasons: Record<string, number> = {};
  let linked = 0, verifyFailures = 0;
  const raceConflict = (electionId: string, reason: string) => {
    const e = elections.find((x) => x.id === electionId)!;
    conflictReasons[reason] = (conflictReasons[reason] ?? 0) + 1;
    findings.push({ kind: COBRA_CASE_CONFLICT, entity: "cobra_election", s1Id: e.s1Nid,
      s2Id: e.id, detail: { reason } });
    summary.reportOnly++;
  };

  for (const action of actions) {
    switch (action.kind) {
      case "unchanged": summary.unchanged++; break;
      case "conflict":
        conflictReasons[action.reason] = (conflictReasons[action.reason] ?? 0) + 1;
        findings.push({ kind: COBRA_CASE_CONFLICT, entity: "cobra_election", s1Id: action.s1Nid,
          s2Id: action.electionId, detail: { reason: action.reason } });
        summary.reportOnly++;
        break;
      case "create": {
        summary.created++;
        if (opts.dryRun) break;
        const entry: InsertBaoCobraCase = {
          source: "migrated",
          statusId: action.closed ? statuses.closed : statuses.open,
          ...action.fields,
        };
        try {
          const created = await storage.baoCobraCases.createMigrated(entry, action.closed);
          await s1Elections.setCobraCaseLinkForMigration(action.electionId, created.id);
          linked++;
        } catch (error) {
          // Lost a race with a staff-created case: report, never guess.
          if (error instanceof Error && error.message === "MIGRATED_CASE_CONFLICT") {
            summary.created--;
            raceConflict(action.electionId, "case_created_concurrently");
          } else throw error;
        }
        break;
      }
      case "update": {
        summary.updated++;
        if (opts.dryRun) break;
        const changes: Partial<InsertBaoCobraCase> = { ...action.changes };
        const e = elections.find((x) => x.id === action.electionId)!;
        if (action.closed !== null) changes.statusId = action.closed ? statuses.closed : statuses.open;
        try {
          await storage.baoCobraCases.updateMigrated(action.caseId, changes, electionClosed(e, todayYmd));
        } catch (error) {
          if (error instanceof Error && error.message === "MIGRATED_CASE_CONFLICT") {
            summary.updated--;
            raceConflict(action.electionId, "case_created_concurrently");
          } else throw error;
        }
        break;
      }
      case "link":
        linked++;
        if (!opts.dryRun) await s1Elections.setCobraCaseLinkForMigration(action.electionId, action.caseId);
        break;
      case "delete":
        summary.deleted++;
        if (opts.dryRun) break;
        await storage.baoCobraCases.delete(action.caseId);
        if (action.unlinkElectionId) {
          const current = await s1Elections.getById(action.unlinkElectionId);
          if ((current?.data as { cobraCaseId?: string } | null)?.cobraCaseId === action.caseId) {
            await s1Elections.setCobraCaseLinkForMigration(action.unlinkElectionId, null);
          }
        }
        break;
    }
  }

  // Verify: every non-conflicting S1 COBRA election links to its migrated case.
  opts.onPhase?.("verify");
  if (!opts.dryRun) {
    const conflicted = new Set(findings.map((f) => f.s2Id));
    const after = await readCases();
    const migrated = new Map(after.filter((c) => c.source === "migrated")
      .map((c) => [c.data?.s1ElectionId as string, c]));
    for (const e of await readElections()) {
      if (conflicted.has(e.id)) continue;
      const c = migrated.get(e.id);
      if (!c || e.cobraCaseId !== c.id || c.cobraEffectiveYmd !== e.startYmd ||
        (c.maxPeriodYmd ?? null) !== e.endYmd || c.statusClosed !== electionClosed(e, todayYmd)) {
        verifyFailures++;
      }
    }
  }

  return {
    summary, findings, verifyFailures,
    detail: {
      elections: elections.length, migratedCases, plannedDeletes,
      massDeleteLimit: deleteGuard.limit, allowMassDelete: Boolean(opts.allowMassDelete),
      conflictReasons, linked,
      verification: opts.dryRun ? "plan-only" : "election-case-correspondence",
    },
  };
}
