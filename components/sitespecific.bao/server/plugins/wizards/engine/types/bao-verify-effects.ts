/**
 * Process-time side effects of a Verify Workers decision (duplicate workers
 * v2, section 4). Runs once per posted row, after the row's worker is known,
 * inside the existing per-row processing.
 *
 * - Scenario D (and any attach whose name differs): the row's name is saved
 *   as an alias of the worker.
 * - Scenarios A, C, and B without a document: the row's SSN digits are saved
 *   as Reported SSN (unconfirmed) or Alternate tax ID, with the employer,
 *   upload and row.
 * - Scenario B with a document: the worker's SSN is replaced through the
 *   shared SSN service (old SSN kept as Previous SSN, history written).
 * - A review item opens for the row when the decision calls for one, or when
 *   a side effect could not be applied — never a row failure: the hours have
 *   already posted, so staff sort the identity out afterwards.
 */
import { storage } from "../../../../../../../server/storage/index.js";
import { logger } from "../../../../../../../server/logger.js";
import { SYSTEM_WORKER_ID_TYPE_BY_KIND } from "@shared/worker-identity";
import {
  REPORTED_SSN_BELONGS_TO_OTHER_REVIEW_REASON,
  leavesSsnQuestion,
  ssnQuestionReviewReason,
  type VerifyRowPlan,
} from "./bao-verify-workers";

type PostedPlan = Extract<VerifyRowPlan, { action: "use" | "create" }>;

export async function applyVerifySideEffects(plan: PostedPlan, ctx: {
  workerId: string;
  rowIndex: number;
  row: Record<string, any>;
  wizardId: string;
  employerId: string | null;
  isNewWorker: boolean;
}): Promise<string[]> {
  const { workerId, rowIndex, row, wizardId, employerId } = ctx;
  const d = plan.decision;
  const digitsRaw = String(row.ssn ?? "").replace(/\D/g, "");
  const digits = digitsRaw.length > 0 && digitsRaw.length <= 9 ? digitsRaw.padStart(9, "0") : null;
  const problems: string[] = [];
  const done: string[] = [];

  if (d.recordAlias) {
    try {
      const worker = await storage.workers.getWorker(workerId);
      if (worker?.contactId) {
        const saved = await storage.contactNames.recordName({
          contactId: worker.contactId,
          given: row.firstName?.toString() ?? null,
          family: row.lastName?.toString() ?? null,
          kind: "alias", source: "upload", employerId,
        });
        if (saved?.name) done.push("alias");
      }
    } catch (error) {
      problems.push(`the name on the row could not be saved as an alias (${(error as Error).message})`);
    }
  }

  if (d.replaceSsn && d.documentFileId && digits) {
    try {
      await storage.workerSsnIdentity.replaceSsn({ workerId, newSsn: digits, documentFileId: d.documentFileId, employerId });
      done.push("ssn_replaced");
    } catch (error) {
      problems.push(`the SSN could not be replaced (${(error as Error).message})`);
    }
  } else if ((d.recordSystemId || d.replaceSsn) && digits) {
    const kind = d.recordSystemId?.kind ?? "reported_unconfirmed";
    const typeName = SYSTEM_WORKER_ID_TYPE_BY_KIND[kind].name;
    try {
      const result = await storage.workerSsnIdentity.recordSystemId({
        workerId, kind, value: digits, data: { employerId, wizardId, rowIndex, source: "upload" },
      });
      if (!result.ok) {
        problems.push(result.reason === "held_by_other_worker"
          ? `the ${typeName} ending ${digits.slice(-4)} is already on another worker's record`
          : `the ${typeName} could not be saved (not a usable value)`);
      } else {
        done.push("system_id");
      }
    } catch (error) {
      problems.push(`the ${typeName} could not be saved (${(error as Error).message})`);
    }
  }

  // The SSN question stays open whoever chose the worker (a review-list
  // resolution included): only the fund's confirm-SSN action answers it.
  const ssnQuestion = leavesSsnQuestion(d) && done.includes("system_id");
  const openReview = (plan.openReview && plan.source !== "review") || ssnQuestion || problems.length > 0;
  if (openReview) {
    let reason = ssnQuestion
      ? ssnQuestionReviewReason(plan.scenario, plan.reviewReason)
      : plan.reviewReason ?? (problems.length ? "An identity change from this row could not be applied" : null);
    const otherSsnWorkerId = plan.row.ssnWorkerId && plan.row.ssnWorkerId !== workerId ? plan.row.ssnWorkerId : null;
    if (reason === REPORTED_SSN_BELONGS_TO_OTHER_REVIEW_REASON && otherSsnWorkerId) {
      try {
        const loaded = await storage.workerIdentityReview.loadWorkerIdentities([otherSsnWorkerId]);
        const other = loaded.get(otherSsnWorkerId);
        const otherName = other?.displayName || [other?.given, other?.family].filter(Boolean).join(" ") || null;
        if (otherName) reason = `${REPORTED_SSN_BELONGS_TO_OTHER_REVIEW_REASON} (${otherName})`;
      } catch {
        // Keep base reason if identity lookup fails.
      }
    }
    try {
      await storage.workerIdentityReview.upsertOpenForRow({
        scenario: plan.scenario,
        wizardId, rowIndex, employerId, workerId,
        payload: row,
        provisional: {
          action: d.action,
          workerId,
          newWorker: ctx.isNewWorker,
          reason,
          reviewReason: reason,
          source: plan.source,
          recordAlias: d.recordAlias,
          recordSystemIdKind: d.recordSystemId?.kind ?? null,
          replaceSsn: d.replaceSsn,
          createWithoutSsn: d.createWithoutSsn,
          candidateIds: plan.row.candidateIds,
          ssnWorkerId: plan.row.ssnWorkerId ?? null,
          ...(plan.employerAcknowledgment ? { employerAcknowledgment: plan.employerAcknowledgment } : {}),
          ...(typeof plan.documentAttached === "boolean"
            ? { documentAttached: plan.documentAttached, documentFileId: d.documentFileId ?? null }
            : d.documentFileId
              ? { documentAttached: true, documentFileId: d.documentFileId }
              : {}),
          problems,
          applied: done,
        },
        employerWaiting: false,
      });
    } catch (error) {
      logger.error("Verify Workers review item could not be opened", { service: "bao-verify", wizardId, rowIndex,
        error: (error as Error).message });
      problems.push("the fund review item could not be opened");
    }
  }

  // Staff deciding "a new worker" — or an employer choosing "This is a
  // different person, create a new worker" on Scenario B — records that the
  // matched workers are different people, so the pair is not flagged again.
  if (d.action === "create" && ctx.isNewWorker) {
    if (plan.source === "staff") {
      for (const other of plan.row.candidateIds) {
        if (other === workerId) continue;
        await storage.workerIdentityReview.recordNotDuplicate(workerId, other, plan.decidedBy ?? null,
          "Recorded as a different person in the monthly hours upload Verify Workers step");
      }
    } else if (plan.source === "employer" && plan.scenario === "B") {
      const shownIds = [...new Set([
        ...(plan.row.provisional.workerId && plan.row.reportedWorkerIds.includes(plan.row.provisional.workerId)
          ? [plan.row.provisional.workerId]
          : []),
        ...plan.row.reportedWorkerIds,
      ])];
      for (const other of shownIds) {
        if (other === workerId) continue;
        await storage.workerIdentityReview.recordNotDuplicate(workerId, other, plan.decidedBy ?? null,
          "Employer confirmed different person in the monthly hours upload Verify Workers step");
      }
    }
  }
  return problems;
}
