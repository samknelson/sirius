/**
 * BAO COBRA auto-case service.
 *
 * Opens COBRA cases automatically when coverage ends for a qualifying
 * reason, and closes stale un-elected cases when coverage comes back.
 *
 * Three listeners:
 *
 * 1. TRUST_WMB_SCAN_WORKER_COMPLETED — when a benefit-continuation scan
 *    terminates (deletes) a medical/dental WMB row, and the failure
 *    reasons qualify per the COBRA trigger config (failure-to-pay-premium
 *    plugins are excluded by default), a case is opened for each covered
 *    person losing coverage: the subscriber and every dependent on their
 *    active election.
 *
 * 2. TRUST_ELECTION_SAVED — when a life-event enrollment (divorce/death)
 *    posts an election that removes dependents, a case is opened for each
 *    removed dependent who no longer has active medical/dental coverage.
 *
 * 3. WMB_SAVED — mutual exclusivity: when a person regains active
 *    medical/dental benefits, any active, un-elected COBRA case for them
 *    is closed automatically.
 *
 * All creates go through storage.baoCobraCases.createEnforcingInvariants;
 * ACTIVE_CASE_EXISTS / ACTIVE_BENEFITS_EXIST are treated as idempotent
 * skips, so event replays and rescans never create duplicates.
 */

import { WMB_SAVED, type WmbSavedPayload } from "../../../trust.benefits/server/events";
import { TRUST_WMB_SCAN_WORKER_COMPLETED, type TrustWmbScanWorkerCompletedPayload } from "../../../trust.benefits.scan/server/events";
import { TRUST_ELECTION_SAVED, type TrustElectionSavedPayload } from "../../../trust.elections/server/events";
import { eventBus } from "../../../../server/services/event-bus";
import { storage } from "../../../../server/storage";
import { logger } from "../../../../server/logger";
import { isComponentEnabledSync, isCacheInitialized } from "../../../../server/services/component/cache";
import { createUnifiedOptionsStorage } from "../../../../server/storage/unified-options";
import { computeCobraDeadlines } from "@shared/schema";
import type { InsertBaoCobraCase, BaoCobraCaseSource } from "@shared/schema";
import {
  BAO_COBRA_TRIGGER_CONFIG_VARIABLE,
  baoCobraTriggerConfigSchema,
  resolveTriggerForPlugin,
  triggerAppliesToPerson,
  type BaoCobraTriggerConfig,
} from "@shared/schema";
import { eligibilityPluginRegistry } from "../../../trust.benefits/server/plugins/trust/eligibility/registry";
import { reconcileCobraCaseStatus } from "./bao-cobra-lifecycle";
import { onAfterCommit, runOutsideTransaction } from "../../../../server/storage/transaction-context";

const SERVICE_NAME = "bao-cobra-auto-case";
const COMPONENT_ID = "sitespecific.bao";

const handlerIds: string[] = [];

function componentActive(): boolean {
  return isCacheInitialized() && isComponentEnabledSync(COMPONENT_ID);
}

const unifiedOptions = createUnifiedOptionsStorage();

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

async function loadTriggerConfig(): Promise<BaoCobraTriggerConfig | null> {
  const variable = await storage.variables.getByName(BAO_COBRA_TRIGGER_CONFIG_VARIABLE);
  if (!variable) return null;
  const parsed = baoCobraTriggerConfigSchema.safeParse(variable.value);
  if (!parsed.success) {
    logger.warn("Invalid COBRA trigger config variable; using defaults", {
      service: SERVICE_NAME,
    });
    return null;
  }
  return parsed.data;
}

interface StatusPair {
  openStatusId: string | null;
  closedStatusId: string | null;
}

/** Named lifecycle statuses must be unique; never select an arbitrary option. */
async function resolveStatuses(): Promise<StatusPair> {
  const statuses: Array<{ id: string; name: string; closed: boolean }> = await unifiedOptions.list(
    "bao-cobra-status",
  );
  const open = statuses.filter((s) => !s.closed && s.name.trim().toLowerCase() === "new");
  const closed = statuses.filter((s) => s.closed && s.name.trim().toLowerCase() === "closed");
  const openStatusId = open.length === 1 ? open[0].id : null;
  const closedStatusId = closed.length === 1 ? closed[0].id : null;
  return { openStatusId, closedStatusId };
}

/** Best-effort qualifying-event lookup by name substring (e.g. "divorce"). */
async function findQualifyingEventByName(needle: string): Promise<string | null> {
  const events: Array<{ id: string; name: string }> = await unifiedOptions.list(
    "bao-cobra-qualifying-event",
  );
  const lower = needle.toLowerCase();
  return events.find((e) => e.name?.toLowerCase().includes(lower))?.id ?? null;
}

interface AutoCaseInput {
  source: BaoCobraCaseSource;
  coveredPersonWorkerId: string;
  subscriberWorkerId: string;
  relationship: string | null;
  cobraEffectiveYmd: string;
  qualifyingEventId: string | null;
  medicalBenefitLostId: string | null;
  dentalBenefitLostId: string | null;
  statusId: string;
  provenance: Record<string, unknown>;
}

/**
 * Create a case, treating invariant violations as idempotent skips.
 * Returns what happened so callers (reconciliation) can report counts.
 */
async function createCaseIdempotent(
  input: AutoCaseInput,
): Promise<"created" | "skipped_invariant"> {
  const deadlines = computeCobraDeadlines(input.source, input.cobraEffectiveYmd, null);
  const entry: InsertBaoCobraCase = {
    source: input.source,
    statusId: input.statusId,
    qualifyingEventId: input.qualifyingEventId,
    coveredPersonWorkerId: input.coveredPersonWorkerId,
    subscriberWorkerId: input.subscriberWorkerId,
    relationship: input.relationship,
    cobraEffectiveYmd: input.cobraEffectiveYmd,
    offerYmd: deadlines.offerYmd,
    lastDayToElectYmd: deadlines.lastDayToElectYmd,
    electionMadeYmd: null,
    initialPaymentDeadlineYmd: deadlines.initialPaymentDeadlineYmd,
    paymentStatus: null,
    medicalBenefitLostId: input.medicalBenefitLostId,
    dentalBenefitLostId: input.dentalBenefitLostId,
    maxPeriodYmd: deadlines.maxPeriodYmd,
    data: { auto: true, ...input.provenance },
  };
  try {
    const created = await storage.baoCobraCases.createEnforcingInvariants(entry, false);
    logger.info("Auto-created COBRA case", {
      service: SERVICE_NAME,
      caseId: created.id,
      source: input.source,
      coveredPersonWorkerId: input.coveredPersonWorkerId,
      subscriberWorkerId: input.subscriberWorkerId,
      cobraEffectiveYmd: input.cobraEffectiveYmd,
    });
    return "created";
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "ACTIVE_CASE_EXISTS" || msg === "ACTIVE_BENEFITS_EXIST") {
      logger.info("Skipped auto COBRA case (invariant)", {
        service: SERVICE_NAME,
        reason: msg,
        source: input.source,
        coveredPersonWorkerId: input.coveredPersonWorkerId,
      });
      return "skipped_invariant";
    }
    throw err;
  }
}

/** Election as of coverage loss determines membership; relation rows supply stable type ids. */
async function mapRelationsToDependents(
  subscriberWorkerId: string,
  relationIds: string[],
): Promise<Array<{ relationId: string; workerId: string; relationship: string | null; relationshipTypeId: string | null }>> {
  if (relationIds.length === 0) return [];
  const wanted = new Set(relationIds);
  const relations = await storage.workerRelations.searchWorkerRelations({
    workerId: subscriberWorkerId,
  });
  const out: Array<{ relationId: string; workerId: string; relationship: string | null; relationshipTypeId: string | null }> = [];
  for (const rel of relations) {
    if (!wanted.has(rel.id)) continue;
    if (!rel.otherWorker?.id) continue;
    out.push({
      relationId: rel.id,
      workerId: rel.otherWorker.id,
      relationship: rel.relationTypeName ?? null,
      relationshipTypeId: rel.relationType ?? null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. WMB termination core (shared by the live listener and reconciliation)
// ---------------------------------------------------------------------------

/** One (worker, month) termination group: failures stay attached to each lost benefit. */
export interface WmbTerminationGroup {
  subscriberWorkerId: string;
  year: number;
  month: number;
  benefits: Array<{
    benefitId: string;
    benefitName?: string | null;
    kind: "medical" | "dental";
    failedPlugins: Array<{ pluginKey: string; reason: string | null }>;
  }>;
  /** Provenance label: "wmb_scan" (live) or "reconcile". */
  trigger: string;
}

export interface TerminationCaseOutcome {
  /** False when no failed plugin is configured to trigger COBRA. */
  qualified: boolean;
  created: number;
  merged: number;
  skippedExisting: number;
  skippedInvariant: number;
}

/**
 * Open (or merge into) COBRA cases for one (worker, month) termination
 * group: ONE case per covered person per month carrying both the medical
 * and dental benefit lost. Covered persons are the subscriber plus every
 * dependent on the election active at the end of the previous month.
 *
 * Per covered person:
 * - an existing case for that person + effective month is reused: if it is
 *   open, un-elected, and missing one of the group's benefits, the missing
 *   benefit is back-filled (merged); otherwise it is left alone (skipped).
 * - otherwise a new case is created (invariant violations = idempotent skip).
 *
 * `dryRun` reports what would happen without writing.
 */
export async function openCobraCasesForTermination(
  group: WmbTerminationGroup,
  opts: { dryRun?: boolean } = {},
): Promise<TerminationCaseOutcome> {
  const outcome: TerminationCaseOutcome = {
    qualified: true,
    created: 0,
    merged: 0,
    skippedExisting: 0,
    skippedInvariant: 0,
  };
  if (group.benefits.length === 0) return outcome;

  const config = await loadTriggerConfig();

  const settingFor = (pluginKey: string) =>
    resolveTriggerForPlugin(config, pluginKey, eligibilityPluginRegistry.get(pluginKey)?.metadata.name);
  if (!group.benefits.some((b) => b.failedPlugins.some((r) => settingFor(r.pluginKey).trigger))) {
    outcome.qualified = false;
    logger.info("WMB termination did not qualify for COBRA", {
      service: SERVICE_NAME,
      workerId: group.subscriberWorkerId,
      year: group.year,
      month: group.month,
      failedPlugins: group.benefits.flatMap((b) => b.failedPlugins.map((r) => r.pluginKey)),
    });
    return outcome;
  }

  const { openStatusId } = await resolveStatuses();
  if (!openStatusId) {
    logger.warn("No open COBRA status configured; cannot auto-create case", {
      service: SERVICE_NAME,
    });
    return outcome;
  }

  const cobraEffectiveYmd = `${group.year}-${String(group.month).padStart(2, "0")}-01`;

  /** Reuse/merge an existing case for the person+month, or create one. */
  const upsertForPerson = async (
    coveredPersonWorkerId: string,
    relationship: string | null,
    relationshipTypeId: string | null,
    isSubscriber: boolean,
    extraProvenance: Record<string, unknown> = {},
  ): Promise<void> => {
    const applicable = group.benefits.map((benefit) => ({
      benefit,
      failures: benefit.failedPlugins.filter((r) =>
        triggerAppliesToPerson(settingFor(r.pluginKey), relationshipTypeId, isSubscriber)),
    })).filter((entry) => entry.failures.length > 0);
    if (applicable.length === 0) return;
    const medicalBenefitLostId = applicable.find(({ benefit }) => benefit.kind === "medical")?.benefit.benefitId ?? null;
    const dentalBenefitLostId = applicable.find(({ benefit }) => benefit.kind === "dental")?.benefit.benefitId ?? null;
    const qualifyingEventId = applicable.flatMap(({ failures }) => failures)
      .map((r) => settingFor(r.pluginKey).qualifyingEventId)
      .find((id) => Boolean(id)) ?? null;
    const provenance = {
      trigger: group.trigger,
      benefits: applicable.map(({ benefit }) => ({
        benefitId: benefit.benefitId, benefitName: benefit.benefitName ?? null, kind: benefit.kind,
      })),
      month: group.month,
      year: group.year,
      failedPlugins: applicable.flatMap(({ failures }) => failures),
    };
    const existing = await storage.baoCobraCases.listForCoveredPersonEffective(
      coveredPersonWorkerId,
      cobraEffectiveYmd,
    );
    if (existing.length > 0) {
      // Merge: back-fill a missing benefit onto an open, un-elected case.
      const mergeable = existing.find(
        (c) => !c.statusClosed && !c.theCase.electionMadeYmd,
      );
      const patch: Partial<InsertBaoCobraCase> = {};
      if (mergeable) {
        if (medicalBenefitLostId && !mergeable.theCase.medicalBenefitLostId) {
          patch.medicalBenefitLostId = medicalBenefitLostId;
        }
        if (dentalBenefitLostId && !mergeable.theCase.dentalBenefitLostId) {
          patch.dentalBenefitLostId = dentalBenefitLostId;
        }
      }
      if (mergeable && Object.keys(patch).length > 0) {
        if (!opts.dryRun) {
          await storage.baoCobraCases.update(mergeable.theCase.id, patch);
          logger.info("Merged benefit onto existing COBRA case", {
            service: SERVICE_NAME,
            caseId: mergeable.theCase.id,
            coveredPersonWorkerId,
            cobraEffectiveYmd,
            patch,
          });
        }
        outcome.merged++;
      } else {
        outcome.skippedExisting++;
      }
      return;
    }

    if (opts.dryRun) {
      outcome.created++;
      return;
    }
    const result = await createCaseIdempotent({
      source: "wmb_event",
      coveredPersonWorkerId,
      subscriberWorkerId: group.subscriberWorkerId,
      relationship,
      cobraEffectiveYmd,
      qualifyingEventId,
      medicalBenefitLostId,
      dentalBenefitLostId,
      statusId: openStatusId,
      provenance: { ...provenance, ...extraProvenance },
    });
    if (result === "created") outcome.created++;
    else outcome.skippedInvariant++;
  };

  // Subscriber's own case.
  await upsertForPerson(group.subscriberWorkerId, "self", null, true);

  // One case per covered dependent on the election that was active when
  // coverage ended — as of the last day before the termination month, so
  // replays/backfills target the dependents actually covered at the time.
  const effectiveDate = new Date(Date.UTC(group.year, group.month - 1, 1));
  effectiveDate.setUTCDate(0); // last day of the previous month
  const asOfYmd = effectiveDate.toISOString().slice(0, 10);
  const election = await storage.workerTrustElections.getActiveByWorkerAsOf(
    group.subscriberWorkerId,
    asOfYmd,
  );
  const relationIds = election?.relationshipIds ?? [];
  const dependents = await mapRelationsToDependents(group.subscriberWorkerId, relationIds);
  for (const dep of dependents) {
    await upsertForPerson(dep.workerId, dep.relationship, dep.relationshipTypeId, false, { relationId: dep.relationId });
  }

  return outcome;
}

// ---------------------------------------------------------------------------
// 1b. WMB terminate listener
// ---------------------------------------------------------------------------

async function handleWmbScanWorkerCompleted(
  payload: TrustWmbScanWorkerCompletedPayload,
): Promise<void> {
  if (!componentActive()) return;

  // A termination is ANY failed "continue" scan — the benefit was covered
  // the previous month and the worker did not qualify to keep it, whether
  // or not a coverage row existed to delete (aligned with the
  // trust-wmb-terminate denorm plugin; `action === "delete"` is kept as a
  // legacy fallback for payloads that predate the `eligible` field).
  const terminations = payload.actions.filter(
    (a) =>
      a.scanType === "continue" &&
      (a.eligible === false || (a.action === "delete" && a.executed !== false)),
  );
  if (terminations.length === 0) return;

  try {
    // Group the month's terminated med/dental benefits into ONE case per
    // covered person (medical + dental combined).
    const benefits: WmbTerminationGroup["benefits"] = [];
    for (const action of terminations) {
      const kind = await storage.baoCobraCases.classifyMedicalDentalBenefit(action.benefitId);
      if (!kind) continue; // COBRA only applies to medical/dental coverage.
      const failedPlugins = (action.pluginResults ?? [])
        .filter((p) => !p.eligible)
        .map((r) => ({ pluginKey: r.pluginKey, reason: r.reason ?? null }));
      benefits.push({ benefitId: action.benefitId, benefitName: action.benefitName, kind, failedPlugins });
    }
    if (benefits.length === 0) return;

    await openCobraCasesForTermination({
      subscriberWorkerId: payload.workerId,
      year: payload.year,
      month: payload.month,
      benefits,
      trigger: "wmb_scan",
    });
  } catch (err) {
    logger.error("COBRA auto-case from WMB termination failed", {
      service: SERVICE_NAME,
      workerId: payload.workerId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// 2. Life-event election listener
// ---------------------------------------------------------------------------

const QUALIFYING_LIFE_EVENTS = new Set(["divorce", "death"]);

async function handleElectionSaved(payload: TrustElectionSavedPayload): Promise<void> {
  if (!componentActive()) return;
  if (payload.operation !== "created" || payload.enrollmentType !== "life_event") return;

  try {
    const election = await storage.workerTrustElections.getById(payload.electionId);
    if (!election) return;
    const data = (election.data ?? {}) as Record<string, unknown>;
    const eventType = typeof data.eventType === "string" ? data.eventType : null;
    if (!eventType || !QUALIFYING_LIFE_EVENTS.has(eventType)) return;

    const sourceElectionId =
      typeof data.sourceElectionId === "string" ? data.sourceElectionId : null;
    if (!sourceElectionId) return;
    const sourceElection = await storage.workerTrustElections.getById(sourceElectionId);
    if (!sourceElection) return;

    const newIds = new Set(election.relationshipIds ?? []);
    const removedRelationIds = (sourceElection.relationshipIds ?? []).filter(
      (id) => !newIds.has(id),
    );
    if (removedRelationIds.length === 0) return;

    const { openStatusId } = await resolveStatuses();
    if (!openStatusId) {
      logger.warn("No open COBRA status configured; cannot auto-create case", {
        service: SERVICE_NAME,
      });
      return;
    }
    const qualifyingEventId = await findQualifyingEventByName(eventType);

    // Medical/dental benefits the dependents were covered under.
    let medicalBenefitLostId: string | null = null;
    let dentalBenefitLostId: string | null = null;
    for (const benefitId of sourceElection.benefitIds ?? []) {
      const kind = await storage.baoCobraCases.classifyMedicalDentalBenefit(benefitId);
      if (kind === "medical" && !medicalBenefitLostId) medicalBenefitLostId = benefitId;
      if (kind === "dental" && !dentalBenefitLostId) dentalBenefitLostId = benefitId;
    }
    if (!medicalBenefitLostId && !dentalBenefitLostId) return; // no med/dental coverage lost

    const dependents = await mapRelationsToDependents(
      payload.workerId,
      removedRelationIds,
    );
    for (const dep of dependents) {
      await createCaseIdempotent({
        source: "life_event",
        coveredPersonWorkerId: dep.workerId,
        subscriberWorkerId: payload.workerId,
        relationship: dep.relationship,
        cobraEffectiveYmd: payload.startYmd,
        qualifyingEventId,
        medicalBenefitLostId,
        dentalBenefitLostId,
        statusId: openStatusId,
        provenance: {
          trigger: "life_event",
          eventType,
          electionId: payload.electionId,
          sourceElectionId,
          relationId: dep.relationId,
        },
      });
    }
  } catch (err) {
    logger.error("COBRA auto-case from life event failed", {
      service: SERVICE_NAME,
      electionId: payload.electionId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// 3. Mutual exclusivity: close un-elected cases when coverage returns
// ---------------------------------------------------------------------------

async function handleWmbSaved(payload: WmbSavedPayload): Promise<void> {
  if (!componentActive()) return;
  if (payload.isDeleted) return;

  try {
    const openCases = await storage.baoCobraCases.listActiveUnelectedCasesForCoveredPerson(
      payload.workerId,
    );
    if (openCases.length === 0) return;
    if (!(await storage.baoCobraCases.hasActiveMedicalOrDentalBenefits(payload.workerId))) {
      return;
    }
    for (const openCase of openCases) {
      const result = await runOutsideTransaction(() =>
        reconcileCobraCaseStatus(openCase.id, { mode: "live" }));
      if (result.blockers.length) logger.error("COBRA benefits-restored closure blocked", {
        service: SERVICE_NAME,
        caseId: openCase.id,
        blockers: result.blockers,
      });
    }
  } catch (err) {
    logger.error("COBRA auto-close failed", {
      service: SERVICE_NAME,
      workerId: payload.workerId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// Init / shutdown
// ---------------------------------------------------------------------------

export function initBaoCobraAutoCase(): void {
  if (handlerIds.length > 0) {
    logger.warn("BAO COBRA auto-case already initialized", { service: SERVICE_NAME });
    return;
  }
  handlerIds.push(
    eventBus.on({
      name: "bao-cobra-auto-case-wmb-terminate",
      description:
        "Opens COBRA cases when a WMB scan terminates a medical/dental benefit for a qualifying (configured) reason.",
      event: TRUST_WMB_SCAN_WORKER_COMPLETED,
      handler: handleWmbScanWorkerCompleted,
    }),
    eventBus.on({
      name: "bao-cobra-auto-case-life-event",
      description:
        "Opens COBRA cases for dependents removed by a divorce/death life-event enrollment.",
      event: TRUST_ELECTION_SAVED,
      handler: handleElectionSaved,
    }),
    eventBus.on({
      name: "bao-cobra-auto-close",
      description:
        "Closes active un-elected COBRA cases when the person regains active medical/dental benefits.",
      event: WMB_SAVED,
      handler: async (payload) => {
        // WMB_SAVED is emitted inside createWorkerBenefit's transaction so
        // charge listeners can participate atomically. This reconciliation
        // uses a fresh connection: wait for commit before querying benefits,
        // and do nothing if that benefit write rolls back.
        if (payload.isDeleted || !componentActive()) return;
        onAfterCommit(() => {
          void runOutsideTransaction(() => handleWmbSaved(payload));
        });
      },
    }),
  );
  logger.info("BAO COBRA auto-case initialized", { service: SERVICE_NAME });
}

export function shutdownBaoCobraAutoCase(): void {
  for (const id of handlerIds) {
    eventBus.off(id);
  }
  handlerIds.length = 0;
}
