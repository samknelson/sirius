import { createHash } from "node:crypto";
import type { WizardStepContext, WizardStepHandler } from "../../../../../../server/plugins/wizards/types";
import type { BaoMonthlyHoursWizard } from "../engine/types/bao_monthly_hours";
import {
  EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON,
  VERIFY_SCAN_VERSION,
  WHICH_SSN_REVIEW_REASON,
  blockingRows,
  currentVerifyMode,
  decisionFor,
  maskSsnDigits,
  readDecisions,
  decisionsImpactKey,
  leavesSsnQuestion,
  readScan,
  ssnQuestionReviewReason,
  verifyProcessBlocker,
  verifyScanOutdated,
  type EmployerAcknowledgment,
  type StoredDecision,
  type VerifyImpact,
  type VerifyRow,
  type VerifyRowDecision,
  type VerifyScan,
  type VerifyScenario,
} from "../engine/types/bao-verify-workers";
import {
  classifyUploadRowScenario,
  compareMatchScores,
  normalizeIdentity,
  SCENARIO_REVIEW_REASONS,
  scoreWorkerMatch,
  type NormalizedIdentity,
  type ProvisionalDecision,
  type ScenarioCandidate,
} from "../../../../../worker.duplicates/server/services/worker-match";
import { workerMergeUrl } from "../../../../../worker.merge/shared/worker-merge";
import { getWorkerMatchSettings, type WorkerMatchSettings } from "../../../../../worker.duplicates/server/services/worker-match/settings";
import { loadWorkerMatchExtras } from "../../../../../worker.duplicates/server/storage/workers/match-index";
import { checkAccessInline } from "../../../../../../server/services/access-policy-evaluator";
import { getEffectiveUser } from "../../../../../../server/modules/masquerade";
import { IDENTITY_SCENARIO_LABELS, SSN_DOCUMENT_FILE_TYPE, type IdentityScenario } from "@shared/worker-identity";
import { validateSSN } from "@shared/utils/ssn";
import { uploadLaunchArguments } from "../../../../shared/s1-imported-upload";
import { resolveHoursBenefitLag } from "../../../services/sitespecific/bao/dc-grant";
import { getEntityFileContext } from "../../../../../../server/services/entity-files/registry";
import { uploadEntityAttachment } from "../../../../../../server/services/entity-files/upload";
import { logger, storageLogger } from "../../../../../../server/logger";
import { runInTransaction } from "../../../../../../server/storage/transaction-context";
import { forbidden, refused } from "../../../../../../server/plugins/wizards/step-refusal";

/**
 * BAO monthly hours "Verify Workers" step, v2 (duplicate workers v2,
 * sections 3–5).
 *
 * The scan classifies every row with the shared scenario classifier
 * (scenarios A–D, verbatim names) and stores its provisional decision and
 * impact facts. No row is ever held or left out of hours or billing:
 *
 * - `post_and_flag`: every row posts under its provisional decision at
 *   Process; flagged rows open a Worker Identity Review item then.
 * - `stop_and_resolve`: a row flagged at a stop level refuses Process until
 *   it is resolved — by a corrected file, the employer picking a worker they
 *   report or uploading an SSN document (scenario B), or staff resolving the
 *   row's "Employer is waiting" review item.
 * - unset: matches are shown as warnings; rows post exactly as before.
 *
 * Decisions are server-owned: the client names an action, the server
 * computes what Process does.
 */

function rowKeyOf(padded: string | null, given: string | null, family: string | null, dob: string | null): string {
  return createHash("sha256").update(JSON.stringify([padded, given, family, dob])).digest("hex").slice(0, 16);
}

export function computeVerifyInputHash(
  uploadedFileId: string | null | undefined,
  parsed: ReadonlyArray<{ rowIndex: number; padded: string | null; firstName: string | null; lastName: string | null; dateOfBirth: string | null }>,
): string {
  const h = createHash("sha256");
  h.update(JSON.stringify(uploadedFileId ?? null));
  for (const p of parsed) {
    h.update("\n");
    h.update(JSON.stringify([p.rowIndex, p.padded, p.firstName, p.lastName, p.dateOfBirth]));
  }
  return h.digest("hex").slice(0, 32);
}

interface ParsedRow {
  rowIndex: number;
  padded: string | null;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  identity: NormalizedIdentity;
  raw: Record<string, unknown>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthLabel(ymd: string | null): string | null {
  if (!ymd) return null;
  const [y, m] = ymd.split("-").map((v) => parseInt(v, 10));
  return Number.isFinite(y) && m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : null;
}

function addMonthsYmd(ymd: string, n: number): string {
  const [y, m] = ymd.split("-").map((v) => parseInt(v, 10));
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}-01`;
}

function last4(ssn: string | null | undefined): string | null {
  const d = (ssn || "").replace(/\D/g, "");
  return d.length >= 4 ? d.slice(-4) : null;
}

export interface VerifyDisplayPart {
  text: string;
  kind?: "name" | "ssn" | "dob" | "identifier";
}

function joinDisplayParts(parts: VerifyDisplayPart[]): string {
  return parts.map((p) => p.text).join("");
}

async function isStaff(ctx: WizardStepContext): Promise<boolean> {
  try {
    return (await checkAccessInline(ctx.req, "staff")).granted;
  } catch {
    return false;
  }
}

async function actorInfo(ctx: WizardStepContext): Promise<{ userId: string | null; userEmail: string | null; userName: string | null }> {
  const { dbUser } = await getEffectiveUser((ctx.req as any).session ?? {}, (ctx.req as any).user);
  const userName = [dbUser?.firstName, dbUser?.lastName].filter(Boolean).join(" ").trim() || dbUser?.email || null;
  return {
    userId: dbUser?.id ?? null,
    userEmail: dbUser?.email ?? null,
    userName,
  };
}

/** The stored (value-free) form of a classifier decision: the SSN is re-read from the file at Process. */
function storedDecision(d: ProvisionalDecision, documentFileId?: string | null): VerifyRowDecision {
  return {
    action: d.action,
    workerId: d.workerId,
    recordAlias: d.recordAlias,
    recordSystemId: d.recordSystemId
      ? { kind: d.recordSystemId.kind, ...(d.recordSystemId.subtype ? { subtype: d.recordSystemId.subtype } : {}) }
      : null,
    replaceSsn: d.replaceSsn,
    ...(documentFileId ? { documentFileId } : {}),
    createWithoutSsn: d.createWithoutSsn,
  };
}

function parseRows(engine: BaoMonthlyHoursWizard, mappedRows: Record<string, any>[]): ParsedRow[] {
  return mappedRows.map((row, i) => {
    const digits = (row.ssn?.toString().trim() || "").replace(/\D/g, "");
    const padded = digits.length > 0 && digits.length <= 9 ? digits.padStart(9, "0") : null;
    const firstName = row.firstName?.toString().trim() || null;
    const lastName = row.lastName?.toString().trim() || null;
    let dateOfBirth: string | null = null;
    const rawDob = row.dateOfBirth?.toString().trim();
    if (rawDob) {
      try { dateOfBirth = (engine as any).parseDate(rawDob) ?? null; } catch { dateOfBirth = null; }
    }
    return { rowIndex: i, padded, firstName, lastName, dateOfBirth, raw: row,
      identity: normalizeIdentity({ given: firstName, family: lastName, ssn: padded, birthDate: dateOfBirth }) };
  });
}

/**
 * Library candidates for a row, plus the worker holding the row's SSN as
 * actual SSN scored explicitly: the candidate query drops level "none",
 * which is exactly the "different name and birth date on this SSN" case of
 * scenario D.
 */
async function scoreRow(ctx: WizardStepContext, p: ParsedRow, holderId: string | null): Promise<ScenarioCandidate[]> {
  const found = await ctx.storage.workers.findWorkerMatchCandidates(
    { given: p.firstName, family: p.lastName, ssn: p.padded, birthDate: p.dateOfBirth }, { scope: "all" });
  const out: ScenarioCandidate[] = found.map((c) => ({ workerId: c.workerId, score: c.score }));
  if (holderId && !out.some((c) => c.workerId === holderId)) {
    const [ident, extras] = await Promise.all([
      ctx.storage.workerIdentityReview.loadWorkerIdentities([holderId]),
      loadWorkerMatchExtras([holderId]),
    ]);
    const w = ident.get(holderId);
    if (w) {
      const extra = extras.get(holderId);
      const existing = normalizeIdentity({ given: w.given, middle: w.middle, family: w.family, ssn: w.ssn,
        birthDate: w.birthDate, aliases: extra?.aliases, altSsns: extra?.altSsns });
      out.push({ workerId: holderId, score: scoreWorkerMatch(p.identity, existing) });
    }
  }
  return out;
}

function classifierSettings(s: WorkerMatchSettings) {
  return { uploadMode: s.uploadMode, stopLevels: s.stopLevels, allowInvalidTaxId: s.allowInvalidTaxId };
}

/**
 * Staff resolving a row's review item elsewhere (the review list) becomes
 * the row's decision: confirmed keeps the provisional decision, changed
 * applies the item's recorded resolution when it carries one. Persists the
 * merged decisions when anything changed; returns the current data.
 */
export async function reconcileResolvedReviews(ctx: Pick<WizardStepContext, "storage" | "wizardId">, wizard: { data: unknown }): Promise<any> {
  const data = (wizard.data as any) || {};
  const scan = readScan(data);
  if (!scan || scan.mode !== "stop_and_resolve") return data;
  const pending = scan.rows.filter((row) => row.reviewItemId && !decisionFor(row, readDecisions(data)));
  if (pending.length === 0) return data;
  // Locked read-modify-write on the current upload, so a row decided
  // meanwhile (Verify step or review list) is never overwritten.
  return runInTransaction(async () => {
    await ctx.storage.wizards.lockForUpdate(ctx.wizardId);
    const fresh = await ctx.storage.wizards.getById(ctx.wizardId);
    const freshData = (fresh?.data as any) || {};
    const freshScan = readScan(freshData);
    if (!freshScan || freshScan.mode !== "stop_and_resolve") return freshData;
    const decisions = { ...readDecisions(freshData) };
    let changed = false;
    for (const row of freshScan.rows) {
      if (!row.reviewItemId || decisionFor(row, decisions)) continue;
      const item = await ctx.storage.workerIdentityReview.getById(row.reviewItemId);
      if (!item || (item.status !== "confirmed" && item.status !== "changed")) continue;
      const prov = (item.provisional ?? {}) as Record<string, any>;
      const res = prov.resolution as { action?: string; workerId?: string | null } | undefined;
      let result: VerifyRowDecision = row.provisional;
      if (item.status === "changed" && res?.action === "attach" && res.workerId) {
        result = { ...row.provisional, action: "attach", workerId: res.workerId, recordAlias: true,
          createWithoutSsn: false, replaceSsn: false };
      } else if (item.status === "changed" && res?.action === "create") {
        result = { ...row.provisional, action: "create", workerId: null, recordAlias: false,
          createWithoutSsn: row.provisional.createWithoutSsn || !!row.ssnWorkerId, replaceSsn: false };
      }
      // Resolving the stopped row decides the worker only: a reported SSN
      // saved unconfirmed still opens "Which SSN is right?" at Process.
      const ssnQuestion = leavesSsnQuestion(result);
      decisions[String(row.rowIndex)] = { kind: "review_resolved", result, scenario: row.scenario, openReview: ssnQuestion,
        reviewReason: ssnQuestion ? ssnQuestionReviewReason(row.scenario, row.reviewReason) : row.reviewReason, rowKey: row.rowKey, decidedBy: item.resolvedBy ?? null, byStaff: true,
        decidedAt: (item.resolvedAt ?? new Date()).toISOString?.() ?? new Date().toISOString() };
      changed = true;
    }
    if (!changed) return freshData;
    const patch = { newWorkerDecisions: decisions, previewResults: null };
    const updated = await ctx.storage.wizards.mergeData(ctx.wizardId, patch);
    return updated ? { ...freshData, ...patch } : freshData;
  });
}

/** Blocking keys for O(n)-like in-file duplicate detection on new-worker rows. */
function sameFileBlockKeys(p: ParsedRow): string[] {
  const keys: string[] = [];
  for (const tok of p.identity.tokens) keys.push(`t:${tok}`);
  if (p.identity.ssn) {
    keys.push(`s4:${p.identity.ssn.slice(-4)}`);
    keys.push(`s5:${p.identity.ssn.slice(0, 5)}`);
  }
  if (p.identity.birthDate) keys.push(`d:${p.identity.birthDate}`);
  return keys;
}

/** What an employer may do on a stopped row. */
export function employerOptions(row: VerifyRow): string[] {
  if (row.hardReject || row.provisional.action === "reject") {
    return ["fix_file"];
  }
  const targetReported = !!row.provisional.workerId && row.reportedWorkerIds.includes(row.provisional.workerId);
  if (row.incorrectlyReportedConfirm) {
    return targetReported ? ["fix_file", "confirm_incorrect_ssn"] : ["fix_file"];
  }
  if (row.scenario === "A" && row.level === "strong" && targetReported) {
    return ["fix_file", "acknowledge_a"];
  }
  if (row.nearSsnMatch) {
    return ["fix_file"];
  }
  if (row.scenario === "B" && targetReported) {
    return ["fix_file", "ssn_changed", "create_new_b"];
  }
  if (row.scenario === "new_worker" && row.level === "medium") {
    return ["fix_file", "create_new_possible_dup"];
  }
  return ["fix_file"];
}

export function buildVerifyStep(engine: BaoMonthlyHoursWizard): WizardStepHandler {
  /** Impact facts for scanned rows: hours and dollars from the Preview calculation. */
  async function computeImpacts(ctx: WizardStepContext, wizard: any, scan: VerifyScan,
    decisions: Record<string, StoredDecision>): Promise<void> {
    let preview: Awaited<ReturnType<BaoMonthlyHoursWizard["computePreview"]>> | null = null;
    try {
      preview = await engine.computePreview(ctx.wizardId, { verifyNewWorkers: scan, newWorkerDecisions: decisions });
    } catch (error) {
      logger.warn("Verify Workers impact could not use the Preview calculation", { service: "bao-verify",
        wizardId: ctx.wizardId, error: (error as Error).message });
    }
    let lag: number | null = null;
    if (wizard.entityId && scan.workMonthYmd) {
      try { lag = await resolveHoursBenefitLag(wizard.entityId, scan.workMonthYmd); } catch { lag = null; }
    }
    const byRow = new Map((preview?.workers ?? []).map((w) => [w.rowIndex, w]));
    const { mappedRows } = preview ? { mappedRows: null } : await engine.loadMappedRows(ctx.wizardId);
    for (const row of scan.rows) {
      const w = byRow.get(row.rowIndex);
      const raw = mappedRows?.[row.rowIndex];
      const hours = w ? w.totalHours : Number.parseFloat(String(raw?.numberOfHours ?? 0)) || 0;
      const impact: VerifyImpact = {
        hours,
        billed: w ? w.billedAmount : null,
        statusName: w?.statusName ?? null,
        workerDependentCharges: w?.statusCode === "ECHP" ? ["ECHP hours purchase"] : [],
        benefitMonthYmd: lag !== null && scan.workMonthYmd ? addMonthsYmd(scan.workMonthYmd, lag) : null,
        ...(preview && !w ? { replacedByLaterRow: true } : {}),
      };
      row.impact = impact;
    }
  }

  /**
   * Save one row's decision against the CURRENT upload, under a row lock:
   * decisions on different rows (and review-list resolutions, which take
   * the same lock) never overwrite each other. `apply` sees the fresh
   * decisions and that row's fresh decision, and may refuse.
   */
  async function saveRowDecision(ctx: WizardStepContext, scannedAt: string, rowIndex: number,
    apply: (decisions: Record<string, StoredDecision>, row: VerifyRow, existing: StoredDecision | null) => Promise<boolean>): Promise<void> {
    await runInTransaction(async () => {
      await ctx.storage.wizards.lockForUpdate(ctx.wizardId);
      const fresh = await ctx.storage.wizards.getById(ctx.wizardId);
      const freshData = (fresh?.data as any) || {};
      const freshScan = readScan(freshData);
      if (!fresh || !freshScan || freshScan.completedAt !== scannedAt) {
        throw refused("Verify Workers ran again since this page loaded. Reload and decide again.");
      }
      const row = freshScan.rows.find((r) => r.rowIndex === rowIndex);
      if (!row) throw refused("This row is not in the Verify Workers results");
      const decisions: Record<string, StoredDecision> = { ...readDecisions(freshData) };
      if (!(await apply(decisions, row, decisionFor(row, decisions) ?? null))) return;
      // Decisions change what Preview shows, and the impact figures.
      await computeImpacts(ctx, fresh, freshScan, decisions);
      freshScan.impactKey = decisionsImpactKey(decisions);
      const updated = await ctx.storage.wizards.mergeData(ctx.wizardId,
        { verifyNewWorkers: freshScan, newWorkerDecisions: decisions, previewResults: null });
      if (!updated) throw refused("The upload can no longer be changed (it is processing or was processed).");
    });
  }

  return {
    id: "verify",
    name: "Verify Workers",
    description: "Check every row for possible existing workers before processing",
    kind: "run",
    retrySafe: true,
    component: "VerifyNewWorkers",
    getState: (wizard) => {
      const data = (wizard.data as any) || {};
      const vr = data.validationResults;
      const validated = vr && (vr.invalidRows ?? 0) === 0 && !(vr.unmappedStatuses && vr.unmappedStatuses.length > 0);
      if (!validated || !data.verifyNewWorkers) {
        return wizard.currentStep === "verify" ? "in_progress" : "pending";
      }
      // In stop_and_resolve the step stays open while a row is stopped.
      return verifyProcessBlocker(data) ? "in_progress" : "completed";
    },

    run: async (ctx: WizardStepContext) => {
      const { mappedRows, wizard } = await engine.loadMappedRows(ctx.wizardId);
      const employerId = wizard.entityId ?? null;
      const settings = await getWorkerMatchSettings();
      const mode = settings.uploadMode ?? null;
      const prior = (wizard.data as any) || {};
      const priorScan = readScan(prior);
      const priorDecisions = readDecisions(prior);
      const la = uploadLaunchArguments(prior);
      const year = Number(la.year);
      const month = Number(la.month);
      const workMonthYmd = Number.isFinite(year) && month >= 1 && month <= 12
        ? `${year}-${String(month).padStart(2, "0")}-01` : null;

      const parsed = parseRows(engine, mappedRows);
      const holders = await ctx.storage.workers.getWorkersBySSNs(
        parsed.map((p) => p.padded).filter((s): s is string => !!s));

      const rows: VerifyRow[] = [];
      const knownHasValidSsn = new Map<string, boolean>();
      const knownReported = new Map<string, boolean>();
      const enrichCandidates = async (candidates: ScenarioCandidate[]): Promise<ScenarioCandidate[]> => {
        if (candidates.length === 0) return candidates;
        const missingIdentity = [...new Set(candidates.map((c) => c.workerId).filter((id) => !knownHasValidSsn.has(id)))];
        if (missingIdentity.length > 0) {
          const loaded = await ctx.storage.workerIdentityReview.loadWorkerIdentities(missingIdentity);
          for (const id of missingIdentity) {
            const ssn = loaded.get(id)?.ssn;
            knownHasValidSsn.set(id, !!(ssn && validateSSN(ssn).valid));
          }
        }
        if (employerId) {
          const missingReported = [...new Set(candidates.map((c) => c.workerId).filter((id) => !knownReported.has(id)))];
          if (missingReported.length > 0) {
            const reported = await ctx.storage.workerIdentityReview.workersReportedByEmployer(employerId, missingReported);
            for (const id of missingReported) knownReported.set(id, reported.has(id));
          }
        }
        return candidates.map((c) => ({
          ...c,
          hasValidSsn: knownHasValidSsn.get(c.workerId) ?? false,
          ...(employerId ? { reportedByEmployer: knownReported.get(c.workerId) ?? false } : {}),
        }));
      };
      const cache = new Map<string, ReturnType<typeof classifyUploadRowScenario> & { candidateIds: string[]; nearSsnMatch: boolean }>();
      const provisionalCreates: ParsedRow[] = [];
      const rowByIndex = new Map<number, VerifyRow>();
      for (let n = 0; n < parsed.length; n++) {
        const p = parsed[n];
        if (n % 50 === 0) void ctx.reportProgress(Math.min(80, Math.round((n / Math.max(1, parsed.length)) * 80)));
        if (!p.padded && !p.firstName && !p.lastName) continue;
        const holderId = p.padded ? holders.get(p.padded)?.id ?? null : null;
        const cacheKey = JSON.stringify([p.padded, p.firstName, p.lastName, p.dateOfBirth]);
        let result = cache.get(cacheKey);
        if (!result) {
          const rawCandidates = await scoreRow(ctx, p, holderId);
          const candidates = await enrichCandidates(rawCandidates);
          const r = classifyUploadRowScenario({ row: p.identity, candidates, settings: classifierSettings(settings) });
          const nearSsnMatch = candidates.some(
            (c) => c.score.level !== "none" && (c.score.ssn === "one_digit" || c.score.ssn === "transposed"),
          );
          result = { ...r, candidateIds: candidates
            .filter((c) => c.score.level !== "none" || c.workerId === holderId).map((c) => c.workerId), nearSsnMatch };
          cache.set(cacheKey, result);
        }
        if (result.scenario === "new_worker" && result.decision.action === "create") {
          provisionalCreates.push(p);
        }
        const flagged = result.scenario !== "exact" && result.scenario !== "new_worker" || result.openReview || !!result.incorrectlyReportedConfirm;
        // Rows Process would handle differently from "post by actual SSN":
        // an automatic attach through an alternate ID, or an alias to record.
        const differs = result.decision.action === "attach"
          && (result.decision.workerId !== holderId || result.decision.recordAlias);
        if (!flagged && !differs) continue;
        const verifyRow: VerifyRow = {
          rowIndex: p.rowIndex,
          rowKey: rowKeyOf(p.padded, p.firstName, p.lastName, p.dateOfBirth),
          ssnMasked: maskSsnDigits(p.padded ?? ""),
          firstName: p.firstName,
          lastName: p.lastName,
          dateOfBirth: p.dateOfBirth,
          scenario: result.scenario as VerifyScenario,
          flagged,
          level: result.level,
          openReview: result.openReview,
          reviewReason: result.reviewReason,
          stops: result.stops,
          stopReason: result.stopReason,
          ...(result.hardReject ? { hardReject: true } : {}),
          ...(result.nearSsnMatch ? { nearSsnMatch: true } : {}),
          ...(result.incorrectlyReportedConfirm ? { incorrectlyReportedConfirm: true } : {}),
          ...(result.incorrectlyReportedMismatchWorkerId
            ? { incorrectlyReportedMismatchWorkerId: result.incorrectlyReportedMismatchWorkerId }
            : {}),
          provisional: storedDecision(result.decision),
          candidateIds: result.candidateIds,
          reportedWorkerIds: [],
          ssnWorkerId: holderId,
          impact: { hours: 0, billed: null, statusName: null, workerDependentCharges: [], benefitMonthYmd: null },
        };
        rows.push(verifyRow);
        rowByIndex.set(p.rowIndex, verifyRow);
      }

      // Item 1: compare provisional new-worker rows against earlier
      // provisional new-worker rows in the same file (blocked by name token,
      // DOB, or SSN key so 200 new-worker rows in a 2,000-row file stay fast).
      if (provisionalCreates.length > 1) {
        const blocks = new Map<string, ParsedRow[]>();
        for (const p of provisionalCreates) {
          const keys = sameFileBlockKeys(p);
          const seenEarlier = new Set<number>();
          let bestEarlier: ParsedRow | null = null;
          let bestScore: ReturnType<typeof scoreWorkerMatch> | null = null;
          for (const k of keys) {
            const bucket = blocks.get(k);
            if (!bucket) continue;
            for (const earlier of bucket) {
              if (seenEarlier.has(earlier.rowIndex)) continue;
              seenEarlier.add(earlier.rowIndex);
              // Exact same SSN on two rows stays under existing duplicate-row handling.
              if (p.padded && earlier.padded && p.padded === earlier.padded) continue;
              const sc = scoreWorkerMatch(p.identity, earlier.identity);
              if (sc.level !== "strong" && sc.level !== "medium") continue;
              if (!bestScore || compareMatchScores(sc, bestScore) < 0) {
                bestScore = sc;
                bestEarlier = earlier;
              }
            }
          }
          for (const k of keys) {
            let bucket = blocks.get(k);
            if (!bucket) { bucket = []; blocks.set(k, bucket); }
            bucket.push(p);
          }
          if (!bestEarlier || !bestScore) continue;
          const pairLevel = bestScore.level as "strong" | "medium";
          const pairNearSsn = bestScore.ssn === "one_digit" || bestScore.ssn === "transposed";
          const earlierRowNum = bestEarlier.rowIndex + 1;
          const sameFileSummary = {
            rowNumber: earlierRowNum,
            firstName: bestEarlier.firstName,
            lastName: bestEarlier.lastName,
            ssnMasked: maskSsnDigits(bestEarlier.padded ?? ""),
            dateOfBirth: bestEarlier.dateOfBirth,
            ...(pairNearSsn ? { nearSsnMatch: true } : {}),
          };
          const existingRow = rowByIndex.get(p.rowIndex);
          if (existingRow) {
            // Database match wins and drives the row; mention the in-file row in the detail card.
            existingRow.sameFileRow = earlierRowNum;
            existingRow.sameFileRowIndex = bestEarlier.rowIndex;
            existingRow.sameFileRowSummary = sameFileSummary;
          } else {
            const stops = mode === "stop_and_resolve" && settings.stopLevels.includes(pairLevel);
            const newRow: VerifyRow = {
              rowIndex: p.rowIndex,
              rowKey: rowKeyOf(p.padded, p.firstName, p.lastName, p.dateOfBirth),
              ssnMasked: maskSsnDigits(p.padded ?? ""),
              firstName: p.firstName,
              lastName: p.lastName,
              dateOfBirth: p.dateOfBirth,
              scenario: "new_worker",
              flagged: true,
              level: pairLevel,
              openReview: true,
              reviewReason: `Possible duplicate of Row ${earlierRowNum} in this file`,
              stops,
              stopReason: stops
                ? `This looks like the same person as Row ${earlierRowNum} in this file. Please fix your file and upload it again.`
                : null,
              ...(pairNearSsn ? { nearSsnMatch: true } : {}),
              sameFileRow: earlierRowNum,
              sameFileRowIndex: bestEarlier.rowIndex,
              sameFileRowSummary: sameFileSummary,
              provisional: {
                action: "create",
                workerId: null,
                recordAlias: false,
                recordSystemId: null,
                replaceSsn: false,
                createWithoutSsn: false,
              },
              candidateIds: [],
              reportedWorkerIds: [],
              ssnWorkerId: null,
              impact: { hours: 0, billed: null, statusName: null, workerDependentCharges: [], benefitMonthYmd: null },
            };
            rows.push(newRow);
            rowByIndex.set(p.rowIndex, newRow);
          }
        }
        rows.sort((a, b) => a.rowIndex - b.rowIndex);
      }

      // Which of the matched workers this employer reports.
      if (employerId) {
        const ids = [...new Set(rows.flatMap((r) => [...r.candidateIds, ...(r.provisional.workerId ? [r.provisional.workerId] : [])]))];
        const missing = ids.filter((id) => !knownReported.has(id));
        if (missing.length > 0) {
          const reported = await ctx.storage.workerIdentityReview.workersReportedByEmployer(employerId, missing);
          for (const id of missing) knownReported.set(id, reported.has(id));
        }
        for (const r of rows) {
          r.reportedWorkerIds = [...new Set([...r.candidateIds, ...(r.provisional.workerId ? [r.provisional.workerId] : [])])]
            .filter((id) => knownReported.get(id));
        }
      }

      // Keep a prior decision only for the same row identity (rowKey), under
      // the same mode — including when rows shifted index after a re-upload.
      // For same-file pair decisions, also require the earlier row to be unchanged
      // (matching sameFileTargetRowKey) and remap its shifted index.
      const reuseDecision = (r: VerifyRow, d: StoredDecision): StoredDecision | null => {
        if (d.rowKey !== r.rowKey) return null;
        if (d.mode !== undefined && d.mode !== mode) return null;
        const isPairDecision = d.sameFileTargetRowIndex != null || d.notDuplicateWithRowIndex != null;
        if (!isPairDecision) return d;
        if (typeof r.sameFileRowIndex !== "number" || !d.sameFileTargetRowKey) return null;
        const targetParsed = parsed[r.sameFileRowIndex];
        if (!targetParsed) return null;
        const targetKey = rowKeyOf(targetParsed.padded, targetParsed.firstName, targetParsed.lastName, targetParsed.dateOfBirth);
        if (targetKey !== d.sameFileTargetRowKey) return null;
        return {
          ...d,
          ...(d.sameFileTargetRowIndex != null ? { sameFileTargetRowIndex: r.sameFileRowIndex } : {}),
          ...(d.notDuplicateWithRowIndex != null ? { notDuplicateWithRowIndex: r.sameFileRowIndex } : {}),
        };
      };
      const kept: Record<string, StoredDecision> = {};
      const canReusePrior = !priorScan || priorScan.mode === mode;
      if (canReusePrior) {
        const usedPriorKeys = new Set<string>();
        // Pass 1: exact same rowIndex + rowKey.
        for (const r of rows) {
          const k = String(r.rowIndex);
          const d = priorDecisions[k];
          const reused = d ? reuseDecision(r, d) : null;
          if (reused) {
            kept[k] = reused;
            usedPriorKeys.add(k);
          }
        }
        // Pass 2: unchanged row that shifted rowIndex after a row was removed/inserted.
        for (const r of rows) {
          const k = String(r.rowIndex);
          if (kept[k]) continue;
          for (const [pk, d] of Object.entries(priorDecisions)) {
            if (usedPriorKeys.has(pk)) continue;
            const reused = reuseDecision(r, d);
            if (reused) {
              kept[k] = reused;
              usedPriorKeys.add(pk);
              break;
            }
          }
        }
      }

      const uploadedFileId = typeof prior.uploadedFileId === "string" ? prior.uploadedFileId : null;
      const inputHash = computeVerifyInputHash(uploadedFileId, parsed);
      const scan: VerifyScan = {
        version: VERIFY_SCAN_VERSION, mode, checkedRows: parsed.length, workMonthYmd, rows,
        completedAt: new Date().toISOString(),
        uploadedFileId,
        inputHash,
      };

      // stop_and_resolve: every stopped row has an "Employer is waiting"
      // review item from now on (except incorrectlyReportedConfirm, which has
      // no staff review item on confirm). A resolved item stands.
      const keepItems: number[] = [];
      if (mode === "stop_and_resolve") {
        for (const r of rows) {
          if (!r.stops || r.hardReject || r.incorrectlyReportedConfirm) continue;
          const priorRow = priorScan?.rows.find((x) => x.rowIndex === r.rowIndex && x.rowKey === r.rowKey);
          const decided = kept[String(r.rowIndex)];
          if (priorRow?.reviewItemId) {
            const item = await ctx.storage.workerIdentityReview.getById(priorRow.reviewItemId);
            if (item && item.status !== "open" && item.status !== "withdrawn") {
              r.reviewItemId = priorRow.reviewItemId;
              continue;
            }
          }
          const p = parsed[r.rowIndex];
          let reviewReason = r.reviewReason;
          if (reviewReason === SCENARIO_REVIEW_REASONS.reportedSsnBelongsToOther && r.ssnWorkerId && r.ssnWorkerId !== r.provisional.workerId) {
            const loaded = await ctx.storage.workerIdentityReview.loadWorkerIdentities([r.ssnWorkerId]);
            const other = loaded.get(r.ssnWorkerId);
            const otherName = other?.displayName || [other?.given, other?.family].filter(Boolean).join(" ") || null;
            if (otherName) reviewReason = `${SCENARIO_REVIEW_REASONS.reportedSsnBelongsToOther} (${otherName})`;
          } else if (r.incorrectlyReportedMismatchWorkerId) {
            const loaded = await ctx.storage.workerIdentityReview.loadWorkerIdentities([r.incorrectlyReportedMismatchWorkerId]);
            const holder = loaded.get(r.incorrectlyReportedMismatchWorkerId);
            const holderName = holder?.displayName || [holder?.given, holder?.family].filter(Boolean).join(" ") || null;
            if (holderName) {
              reviewReason = `SSN marked as incorrectly reported for ${holderName} is now reported for a different name or date of birth`;
            }
          }
          r.reviewItemId = await ctx.storage.workerIdentityReview.upsertOpenForRow({
            scenario: r.scenario, wizardId: ctx.wizardId, rowIndex: r.rowIndex, employerId,
            workerId: r.provisional.workerId ?? r.incorrectlyReportedMismatchWorkerId ?? null, payload: p.raw,
            provisional: { ...r.provisional, reason: reviewReason, reviewReason, stopReason: r.stopReason,
              candidateIds: r.candidateIds, ssnWorkerId: r.ssnWorkerId ?? null, level: r.level, stoppedRow: true,
              ...(r.incorrectlyReportedMismatchWorkerId
                ? { incorrectlyReportedMismatchWorkerId: r.incorrectlyReportedMismatchWorkerId }
                : {}),
              ...(r.sameFileRow != null ? { sameFileRow: r.sameFileRow } : {}) },
            employerWaiting: !decided,
          });
          keepItems.push(r.rowIndex);
        }
      }
      await ctx.storage.workerIdentityReview.withdrawStaleForWizard(ctx.wizardId, keepItems);

      void ctx.reportProgress(85);
      await computeImpacts(ctx, wizard, scan, kept);
      scan.impactKey = decisionsImpactKey(kept);
      // Decisions change what Preview shows, so a rescan stales it.
      return { data: { verifyNewWorkers: scan, newWorkerDecisions: kept, previewResults: null } };
    },

    getData: async (ctx: WizardStepContext) => {
      const staff = await isStaff(ctx);
      const settings = await getWorkerMatchSettings();
      const mode = settings.uploadMode ?? null;
      const data = await reconcileResolvedReviews(ctx, ctx.wizard);
      const scan = readScan(data);
      let currentInputHash: string | undefined;
      if (scan && scan.inputHash) {
        try {
          const { mappedRows } = await engine.loadMappedRows(ctx.wizardId);
          const uploadedFileId = typeof data.uploadedFileId === "string" ? data.uploadedFileId : null;
          currentInputHash = computeVerifyInputHash(uploadedFileId, parseRows(engine, mappedRows));
        } catch {
          // If the file cannot be read in a unit test or transient error, fall back to uploadedFileId comparison.
        }
      }
      const outdated = scan ? verifyScanOutdated(data, currentInputHash) : !!data.verifyNewWorkers;
      const base = {
        viewer: staff ? "staff" : "employer",
        mode,
        processBlocker: verifyProcessBlocker(data, mode, currentInputHash) ?? null,
        fundContact: { phone: settings.fundContactPhone, email: settings.fundContactEmail },
        scenarioLabels: IDENTITY_SCENARIO_LABELS,
      };
      if (!scan) return { ...base, scan: null, outdated };
      const decisions = readDecisions(data);
      // A decision made since the impacts were computed (here or on the
      // review list) moves the row: show figures for where it now posts.
      if (scan.impactKey !== decisionsImpactKey(decisions)) {
        await computeImpacts(ctx, ctx.wizard, scan, decisions);
        scan.impactKey = decisionsImpactKey(decisions);
      }

      // Identities: every worker for staff; reported workers only for employers.
      const wanted = new Set<string>();
      for (const row of scan.rows) {
        const visible = staff ? [...row.candidateIds, ...(row.ssnWorkerId ? [row.ssnWorkerId] : [])] : row.reportedWorkerIds;
        for (const id of visible) wanted.add(id);
        const d = decisionFor(row, decisions);
        if (staff && d?.result.workerId) wanted.add(d.result.workerId);
        if (staff && row.provisional.workerId) wanted.add(row.provisional.workerId);
      }
      const identities = await ctx.storage.workerIdentityReview.loadWorkerIdentities([...wanted]);
      const visibleWorker = (row: VerifyRow, id: string | null) => {
        if (!id) return null;
        if (!staff && !row.reportedWorkerIds.includes(id)) return null;
        const ident = identities.get(id);
        if (!ident) return null;
        const name = ident.displayName || [ident.given, ident.family].filter(Boolean).join(" ") || null;
        return staff
          ? { workerId: id, name, siriusId: ident.siriusId, birthDate: ident.birthDate, ssnLast4: last4(ident.ssn) }
          : { workerId: id, name, ssnLast4: last4(ident.ssn) };
      };
      const staffReviews = new Map<string, { status: string; employerWaiting: boolean }>();
      if (staff) {
        for (const r of scan.rows) {
          if (!r.reviewItemId) continue;
          const item = await ctx.storage.workerIdentityReview.getById(r.reviewItemId);
          if (item) staffReviews.set(r.reviewItemId, { status: item.status, employerWaiting: item.employerWaiting });
        }
      }

      // For Scenario A strong stopped rows (employer view), load earlier uploads
      // by this employer that reported the matched worker's SSN on file.
      const earlierUploadsByWorker = new Map<string, Array<{ wizardId: string; year: number; month: number; monthLabel: string; href: string }>>();
      const employerId = ctx.wizard.entityId ?? null;
      if (!staff && employerId && typeof ctx.storage.workerIdentityReview.earlierUploadsForWorker === "function") {
        const scenarioAWorkerIds = new Set<string>();
        for (const row of scan.rows) {
          const d = decisionFor(row, decisions);
          const stopped = !!(row.hardReject || row.provisional.action === "reject" || (scan.mode === "stop_and_resolve" && row.stops)) && !d;
          if (stopped && !row.hardReject && row.scenario === "A" && row.level === "strong"
            && row.provisional.workerId && row.reportedWorkerIds.includes(row.provisional.workerId)) {
            scenarioAWorkerIds.add(row.provisional.workerId);
          }
        }
        for (const workerId of scenarioAWorkerIds) {
          const uploads = await ctx.storage.workerIdentityReview.earlierUploadsForWorker(employerId, workerId, ctx.wizardId, 6);
          earlierUploadsByWorker.set(
            workerId,
            uploads.map((u) => ({
              wizardId: u.wizardId,
              year: u.year,
              month: u.month,
              monthLabel: monthLabel(`${u.year}-${String(u.month).padStart(2, "0")}-01`) ?? `${u.year}-${String(u.month).padStart(2, "0")}`,
              href: u.href,
            })),
          );
        }
      }

      const workMonth = monthLabel(scan.workMonthYmd);
      const rows = scan.rows.map((row) => {
        const d = decisionFor(row, decisions);
        const effective = d?.result ?? row.provisional;
        const scenario = d?.scenario ?? row.scenario;
        const isHardReject = !!(row.hardReject || row.provisional.action === "reject");
        const stopped = (isHardReject || (scan.mode === "stop_and_resolve" && row.stops)) && !d;
        const reportedTarget = effective.action === "attach" && !!effective.workerId && row.reportedWorkerIds.includes(effective.workerId);
        const isCrossEmployerD = !staff && scenario === "D" && !reportedTarget && effective.action === "attach" && !stopped;
        const target = effective.action === "attach" ? visibleWorker(row, effective.workerId) : null;
        const workerLabelParts: VerifyDisplayPart[] = effective.action === "create"
          ? [{ text: "a new worker" }]
          : effective.action === "reject"
            ? [{ text: "no worker (rejected)" }]
            : target?.name
              ? [{ text: target.name, kind: "name" }]
              : [{ text: staff ? "the matched worker" : "an existing worker" }];
        const benefitsWorkerParts: VerifyDisplayPart[] = effective.action === "create"
          ? [{ text: "the new worker" }]
          : workerLabelParts;
        const ssnEnd = row.ssnMasked.slice(-4);
        const targetIdent = effective.action === "attach" && effective.workerId ? identities.get(effective.workerId) : undefined;
        const targetHasValidSsn = targetIdent
          ? !!(targetIdent.ssn && validateSSN(targetIdent.ssn).valid)
          : row.reviewReason === SCENARIO_REVIEW_REASONS.invalidSsnOnValidWorker;
        // Worker record outcome, in plain words.
        const recordPartLines: VerifyDisplayPart[][] = [];
        if (effective.action === "reject") {
          recordPartLines.push([{ text: "Row cannot be posted: fix the file and upload it again" }]);
        } else if (effective.action === "create") {
          recordPartLines.push([{ text: effective.createWithoutSsn ? "Creates a new worker with no actual SSN" : "Creates a new worker" }]);
        } else {
          recordPartLines.push([{ text: "Posts to " }, ...workerLabelParts]);
        }
        if (effective.recordAlias && !isCrossEmployerD) {
          const uploadedName = [row.firstName, row.lastName].filter(Boolean).join(" ");
          recordPartLines.push(
            uploadedName
              ? [{ text: 'Saves "' }, { text: uploadedName, kind: "name" }, { text: '" as another name the worker is known by' }]
              : [{ text: 'Saves "" as another name the worker is known by' }],
          );
        }
        if (effective.replaceSsn) {
          recordPartLines.push([
            { text: "Replaces the worker's SSN with the SSN ending " },
            ...(ssnEnd ? [{ text: ssnEnd, kind: "ssn" as const }] : []),
            { text: " (the old SSN is kept as Previous SSN)" },
          ]);
        } else if (effective.recordSystemId?.kind === "reported_unconfirmed") {
          recordPartLines.push([
            { text: "Adds Reported SSN ending " },
            ...(ssnEnd ? [{ text: ssnEnd, kind: "ssn" as const }] : []),
            { text: " as an alternate ID" },
          ]);
        } else if (effective.recordSystemId?.kind === "alt_tax_id") {
          if (effective.action === "attach" && targetHasValidSsn) {
            recordPartLines.push([{ text: "Worker's SSN on file is kept. The reported number is saved as an alternate tax ID" }]);
          } else {
            recordPartLines.push([
              { text: "Adds Alternate tax ID ending " },
              ...(ssnEnd ? [{ text: ssnEnd, kind: "ssn" as const }] : []),
            ]);
          }
        }
        const recordLines = recordPartLines.map(joinDisplayParts);
        const billed = row.impact.billed;
        const employerBalance = row.impact.replacedByLaterRow
          ? "Nothing extra: a later row in this file for the same worker replaces this one."
          : row.impact.workerDependentCharges.length
            ? `${row.impact.workerDependentCharges.join(", ")} depends on which worker gets these hours (election and buildup threshold), so the amount may differ from an exact match.${billed ? ` Hourly billing: $${billed}.` : ""}`
            : billed !== null
              ? `$${billed} billed now. Same as if this row had matched exactly.`
              : "Billed now at the employer's usual rate. Same as if this row had matched exactly.";
        const openReview = d ? d.openReview : row.openReview;
        const rawEffectiveReviewReason = d ? d.reviewReason : row.reviewReason;
        const otherHolderName = staff && row.ssnWorkerId && row.ssnWorkerId !== effective.workerId
          ? (() => {
              const ident = identities.get(row.ssnWorkerId!);
              return ident?.displayName || [ident?.given, ident?.family].filter(Boolean).join(" ") || null;
            })()
          : null;
        const buildReasonParts = (reason: string | null): VerifyDisplayPart[] | null => {
          if (!reason) return null;
          if (staff && reason === SCENARIO_REVIEW_REASONS.reportedSsnBelongsToOther && otherHolderName) {
            return [{ text: `${reason} (` }, { text: otherHolderName, kind: "name" }, { text: ")" }];
          }
          return [{ text: reason }];
        };
        const effectiveReviewReasonParts = buildReasonParts(rawEffectiveReviewReason);
        const displayRowReasonParts = buildReasonParts(row.reviewReason);
        let effectiveStopReasonParts: VerifyDisplayPart[] | null = row.stopReason && stopped ? [{ text: row.stopReason }] : null;
        if (row.incorrectlyReportedConfirm && stopped) {
          if (target?.name && (staff || reportedTarget)) {
            effectiveStopReasonParts = [
              { text: "This SSN was confirmed wrong for " },
              { text: target.name, kind: "name" },
              { text: ". Our records show a different SSN for them. Please fix your file, or confirm this row is " },
              { text: target.name, kind: "name" },
              { text: "." },
            ];
          } else {
            effectiveStopReasonParts = [
              { text: "This SSN was confirmed wrong in our records. Please fix your file and upload it again." },
            ];
          }
        }
        const effectiveStopReason = effectiveStopReasonParts ? joinDisplayParts(effectiveStopReasonParts) : row.stopReason;
        const reasonParts: VerifyDisplayPart[][] = isCrossEmployerD
          ? []
          : [displayRowReasonParts, effectiveStopReasonParts]
              .filter((p): p is VerifyDisplayPart[] => p !== null);
        const followUpParts: VerifyDisplayPart[] | null = scan.mode === null || isCrossEmployerD
          ? null
          : d?.kind === "review_resolved" || (d?.byStaff && row.reviewItemId && scan.mode === "stop_and_resolve")
            ? (openReview
                ? [
                    { text: "Resolved by the fund. Opens a Worker Identity Review item: " },
                    ...(effectiveReviewReasonParts ?? [{ text: ssnQuestionReviewReason(scenario, row.reviewReason) }]),
                  ]
                : [{ text: "Resolved by the fund." }])
          : row.reviewItemId && scan.mode === "stop_and_resolve"
            ? [{ text: d ? "Fund review item stays open; the employer is no longer waiting." : "Fund review item open: Employer is waiting." }]
            : openReview
              ? (effectiveReviewReasonParts
                  ? [{ text: "Opens a Worker Identity Review item: " }, ...effectiveReviewReasonParts, { text: "." }]
                  : [{ text: "Opens a Worker Identity Review item." }])
              : [{ text: "No follow-up review." }];
        const reviewLine = followUpParts ? joinDisplayParts(followUpParts) : null;
        const hoursParts: VerifyDisplayPart[] = [
          { text: `${row.impact.hours} hours for ${workMonth ?? "this month"} go to ` },
          ...workerLabelParts,
        ];
        const benefitsParts: VerifyDisplayPart[] = row.impact.benefitMonthYmd
          ? [
              { text: "Counts toward " },
              ...benefitsWorkerParts,
              { text: `'s eligibility for ${monthLabel(row.impact.benefitMonthYmd)}` },
            ]
          : [
              { text: "Counts toward " },
              ...benefitsWorkerParts,
              { text: `'s eligibility under the plan's usual rules for ${workMonth ?? "this month"}'s hours` },
            ];
        const isScenario = (["A", "B", "C", "D"] as string[]).includes(scenario);
        const isProvisionalB = scenario === "B" && !effective.replaceSsn && (!d || d.kind !== "ssn_changed");
        const scenarioDisplay = isProvisionalB
          ? "Scenario B: Possible changed SSN"
          : isScenario
            ? IDENTITY_SCENARIO_LABELS[scenario as IdentityScenario]
            : scenario === "exact"
              ? "Matched through an alternate ID"
              : "Possible existing worker";
        const review = row.reviewItemId ? staffReviews.get(row.reviewItemId) : undefined;
        const rowOptions = staff
          ? (scan.mode === null
              ? []
              : [
                  "attach",
                  ...(row.sameFileRow != null ? ["same_file_row"] : []),
                  "create",
                  "ssn_changed",
                  ...(d && d.kind !== "review_resolved" ? ["clear"] : []),
                ])
          : stopped ? employerOptions(row)
            : scan.mode === "stop_and_resolve" && d && !d.byStaff && d.kind !== "review_resolved" ? ["clear"] : [];
        const hasAlternativeEmployerOptions = !staff && stopped && !isHardReject && rowOptions.some((o) => o !== "fix_file");
        return {
          rowIndex: row.rowIndex,
          rowReference: `Row ${row.rowIndex + 1}`,
          ssnMasked: row.ssnMasked,
          firstName: row.firstName,
          lastName: row.lastName,
          dateOfBirth: row.dateOfBirth,
          scenario,
          scenarioLabel: scenarioDisplay,
          flagged: row.flagged,
          level: row.level,
          reasons: reasonParts.map(joinDisplayParts),
          reasonParts,
          impact: {
            scenario: isProvisionalB ? "Scenario B: Possible changed SSN" : isScenario ? IDENTITY_SCENARIO_LABELS[scenario as IdentityScenario] : null,
            workerRecord: recordLines,
            workerRecordParts: recordPartLines,
            hours: joinDisplayParts(hoursParts),
            hoursParts,
            benefits: joinDisplayParts(benefitsParts),
            benefitsParts,
            employerBalance,
            followUp: reviewLine,
            followUpParts,
            stop: stopped
              ? {
                reason: effectiveStopReason,
                resolve: isHardReject || (!staff && !hasAlternativeEmployerOptions)
                  ? "Fix the file and upload it again."
                  : "Fix the file and upload it again, or open other ways to resolve this.",
              }
              : null,
            hoursValue: row.impact.hours,
            billedValue: billed,
            workerDependent: row.impact.workerDependentCharges.length > 0,
          },
          // Employer note in post_and_flag for attached rows, and for cross-employer Scenario D in either mode.
          employerNote: isCrossEmployerD || (!staff && scan.mode === "post_and_flag" && effective.action === "attach")
            ? "We matched this row to an existing worker. The fund may follow up." : null,
          minimalEmployerPanel: isCrossEmployerD,
          hardReject: isHardReject,
          ...(row.incorrectlyReportedConfirm ? { incorrectlyReportedConfirm: true } : {}),
          ...(row.sameFileRow != null ? { sameFileRow: row.sameFileRow } : {}),
          ...(row.sameFileRowSummary ? { sameFileRowSummary: row.sameFileRowSummary } : {}),
          earlierUploads: !staff && stopped && !isHardReject && row.scenario === "A" && row.level === "strong" && row.provisional.workerId && reportedTarget
            ? (earlierUploadsByWorker.get(row.provisional.workerId) ?? [])
            : [],
          target,
          workers: (staff ? [...new Set([...row.candidateIds, ...(row.ssnWorkerId ? [row.ssnWorkerId] : [])])] : row.reportedWorkerIds)
            .map((id) => visibleWorker(row, id)).filter(Boolean),
          stopped,
          options: rowOptions,
          canUploadDocument: staff ? scan.mode !== null
            : stopped && !isHardReject && row.scenario === "B" && reportedTarget,
          decision: d ? { kind: d.kind, byStaff: d.byStaff, decidedAt: d.decidedAt } : null,
          ...(staff && row.reviewItemId ? { reviewItemId: row.reviewItemId, reviewStatus: review?.status ?? null,
            employerWaiting: review?.employerWaiting ?? false } : {}),
        };
      });

      // Summary bar.
      const byScenario: Record<string, number> = {};
      let hours = 0;
      let dollars = 0;
      let workerDependent = 0;
      for (const r of rows) {
        if (!r.flagged) continue;
        byScenario[r.scenario] = (byScenario[r.scenario] ?? 0) + 1;
        hours += r.impact.hoursValue;
        dollars += r.impact.billedValue ? parseFloat(r.impact.billedValue) : 0;
        if (r.impact.workerDependent) workerDependent++;
      }
      return {
        ...base,
        outdated,
        scan: { mode: scan.mode, checkedRows: scan.checkedRows, completedAt: scan.completedAt, workMonth },
        modeChanged: scan.mode !== mode,
        summary: {
          flaggedRows: rows.filter((r) => r.flagged).length,
          byScenario,
          hours: Math.round(hours * 100) / 100,
          dollars: dollars.toFixed(2),
          workerDependentRows: workerDependent,
          blockingRows: blockingRows(data).length,
        },
        rows,
      };
    },

    submit: async (ctx: WizardStepContext) => {
      const data = (ctx.wizard.data as any) || {};
      const scan = readScan(data);
      if (!scan) throw refused("Run Verify Workers before choosing what happens to a row");
      if (scan.mode === null) throw refused("The duplicate-worker upload mode is not set: rows post as before and need no decision");
      if (scan.mode !== (await currentVerifyMode())) throw refused("The duplicate-worker upload setting changed. Run Verify Workers again.");
      const staff = await isStaff(ctx);
      const actor = await actorInfo(ctx);
      const userId = actor.userId;
      const body = (ctx.req as any).body ?? {};
      const input = ctx.file
        ? { rowIndex: Number(body.rowIndex), action: "ssn_changed", workerId: typeof body.workerId === "string" ? body.workerId : null }
        : ctx.input as { rowIndex?: number; action?: string; workerId?: string | null };
      const row = scan.rows.find((r) => r.rowIndex === Number(input.rowIndex));
      if (!row) throw refused("This row is not in the Verify Workers results");
      const key = String(row.rowIndex);
      const existing = decisionFor(row, readDecisions(data));
      if (existing?.kind === "review_resolved") throw refused("The fund already resolved this row");
      const isHardReject = !!(row.hardReject || row.provisional.action === "reject");
      const stopped = (isHardReject || (scan.mode === "stop_and_resolve" && row.stops)) && !existing;

      if (input.action === "clear") {
        if (!existing) return { data: {} };
        await saveRowDecision(ctx, scan.completedAt, row.rowIndex, async (decisions, freshRow, current) => {
          if (!current) return false;
          if (current.kind === "review_resolved") throw refused("The fund already resolved this row");
          if (!staff && current.byStaff) throw forbidden("The fund decided this row");
          delete decisions[key];
          if (freshRow.reviewItemId && scan.mode === "stop_and_resolve") {
            await ctx.storage.workerIdentityReview.setEmployerWaiting(freshRow.reviewItemId, true);
          }
          return true;
        });
        return { data: {} };
      }

      // Employers only act on stopped rows, never on hard-reject rows.
      if (!staff && isHardReject) throw forbidden("This row must be fixed in your file and re-uploaded.");
      if (!staff && !stopped) throw forbidden("Only the fund can change how this row is matched");

      const { mappedRows } = await engine.loadMappedRows(ctx.wizardId);
      const parsedAll = parseRows(engine, mappedRows);
      const p = parsedAll[row.rowIndex];
      if (!p || rowKeyOf(p.padded, p.firstName, p.lastName, p.dateOfBirth) !== row.rowKey) {
        throw refused("The file changed since Verify Workers ran. Run it again.");
      }
      const ssnValid = !!p.padded && validateSSN(p.padded).valid;
      const targetReported = !!row.provisional.workerId && row.reportedWorkerIds.includes(row.provisional.workerId);
      let result: VerifyRowDecision;
      let scenario: VerifyScenario = row.scenario;
      let employerAcknowledgment: EmployerAcknowledgment | null = null;
      let documentAttached: boolean | undefined;
      let explicitReviewReason: string | null = null;
      let explicitOpenReview: boolean | undefined;
      let confirmedIncorrectSsn = false;
      let sameFileTargetRowIndex: number | null = null;
      let notDuplicateWithRowIndex: number | null = null;
      const sameFileTargetParsed = typeof row.sameFileRowIndex === "number" ? parsedAll[row.sameFileRowIndex] : null;
      const sameFileTargetRowKey = sameFileTargetParsed
        ? rowKeyOf(sameFileTargetParsed.padded, sameFileTargetParsed.firstName, sameFileTargetParsed.lastName, sameFileTargetParsed.dateOfBirth)
        : null;

      if (input.action === "confirm_incorrect_ssn") {
        if (!row.incorrectlyReportedConfirm || !row.provisional.workerId) {
          throw refused("This action is only available for a match on an Incorrectly reported SSN");
        }
        if (!staff && !targetReported) {
          throw forbidden("You can only confirm a worker your employer reports");
        }
        scenario = "A";
        result = {
          action: "attach",
          workerId: row.provisional.workerId,
          recordAlias: row.provisional.recordAlias,
          replaceSsn: false,
          createWithoutSsn: false,
          recordSystemId: null,
        };
        explicitOpenReview = false;
        confirmedIncorrectSsn = true;
      } else if (input.action === "same_file_row") {
        if (!staff) throw forbidden("Only the fund can attach a row to another row in the file");
        if (typeof row.sameFileRowIndex !== "number") {
          throw refused("This row does not match an earlier row in the same file");
        }
        scenario = "new_worker";
        sameFileTargetRowIndex = row.sameFileRowIndex;
        result = {
          action: "attach",
          workerId: null,
          recordAlias: true,
          replaceSsn: false,
          createWithoutSsn: false,
          recordSystemId: null,
        };
        explicitOpenReview = false;
      } else if (input.action === "acknowledge_a") {
        if (staff) throw refused("Use Attach to choose a worker as staff");
        if (row.scenario !== "A" || row.level !== "strong" || !row.provisional.workerId || !targetReported) {
          throw forbidden("Acknowledgment is only available for a Scenario A strong match on a worker you report");
        }
        const workerId = row.provisional.workerId;
        const acknowledgedAt = new Date().toISOString();
        employerAcknowledgment = {
          userId: actor.userId,
          userEmail: actor.userEmail,
          userName: actor.userName,
          acknowledgedAt,
        };
        scenario = "A";
        result = {
          action: "attach",
          workerId,
          recordAlias: false,
          replaceSsn: false,
          createWithoutSsn: false,
          recordSystemId: { kind: "reported_unconfirmed" },
        };
        explicitReviewReason = WHICH_SSN_REVIEW_REASON;
      } else if (input.action === "attach") {
        if (!staff) throw forbidden("Use the available resolution options for this row or contact the fund");
        const workerId = typeof input.workerId === "string" ? input.workerId : "";
        if (!(await ctx.storage.workers.getWorker(workerId))) throw refused("That worker does not exist");
        const holderMatches = row.ssnWorkerId === workerId;
        result = {
          action: "attach", workerId, recordAlias: true, replaceSsn: false, createWithoutSsn: false,
          recordSystemId: holderMatches || !p.padded ? null
            : ssnValid ? { kind: "reported_unconfirmed" } : { kind: "alt_tax_id" },
        };
      } else if (input.action === "create") {
        if (!staff) {
          const allowedB = row.scenario === "B" && targetReported && !row.ssnWorkerId && ssnValid && !row.nearSsnMatch;
          const allowedMediumDup = row.scenario === "new_worker" && row.level === "medium" && !row.ssnWorkerId && ssnValid && !row.nearSsnMatch;
          if (!allowedB && !allowedMediumDup) {
            throw forbidden("Only the fund can create a new worker for a stopped row");
          }
        }
        if (staff && row.incorrectlyReportedMismatchWorkerId && p.padded && typeof ctx.storage.workerSsnIdentity?.removeSystemId === "function") {
          await ctx.storage.workerSsnIdentity.removeSystemId({
            workerId: row.incorrectlyReportedMismatchWorkerId,
            kind: "incorrectly_reported",
            value: p.padded,
          });
        }
        if (staff && typeof row.sameFileRowIndex === "number") {
          notDuplicateWithRowIndex = row.sameFileRowIndex;
        }
        result = {
          action: "create", workerId: null, recordAlias: false, replaceSsn: false,
          createWithoutSsn: !ssnValid || !!row.ssnWorkerId,
          recordSystemId: !ssnValid && p.padded ? { kind: "alt_tax_id" } : null,
        };
      } else if (input.action === "ssn_changed") {
        const workerId = typeof input.workerId === "string" && input.workerId ? input.workerId : row.provisional.workerId;
        if (!workerId) throw refused("Choose the worker whose SSN changed");
        if (!staff) {
          if (row.scenario !== "B" || row.nearSsnMatch || workerId !== row.provisional.workerId || !row.reportedWorkerIds.includes(workerId)) {
            throw forbidden("SSN change can only be reported for a worker you report on a Scenario B row");
          }
        }
        // Check B3 ownership refusal BEFORE saving any uploaded document so
        // a refused attempt never leaves a stray file on the worker.
        const candidates = await scoreRow(ctx, p, row.ssnWorkerId ?? null);
        if (!candidates.some((c) => c.workerId === workerId)) {
          const ident = await ctx.storage.workerIdentityReview.loadWorkerIdentities([workerId]);
          const w = ident.get(workerId);
          if (!w) throw refused("That worker does not exist");
          candidates.push({ workerId, score: scoreWorkerMatch(p.identity, normalizeIdentity({ given: w.given,
            middle: w.middle, family: w.family, ssn: w.ssn, birthDate: w.birthDate })) });
        }
        const settings = await getWorkerMatchSettings();
        // Employer Scenario B "SSN changed" from an upload NEVER replaces the
        // worker's actual SSN directly: always pass hasDocument: false for
        // employers so replaceSsn stays false and Reported SSN (unconfirmed) is
        // recorded for fund review. Staff keep their existing documented path.
        const r = classifyUploadRowScenario({ row: p.identity, candidates, settings: classifierSettings(settings),
          override: { kind: "ssn_changed", workerId, hasDocument: staff ? !!ctx.file : false } });
        if (r.refused) {
          const details = r.refusedOwnerWorkerId
            ? {
                code: "ssn_belongs_to_other_worker",
                workerId,
                conflictingWorkerId: r.refusedOwnerWorkerId,
                mergeUrl: workerMergeUrl(workerId, r.refusedOwnerWorkerId),
              }
            : undefined;
          throw refused(r.refused, details);
        }
        let documentFileId: string | null = null;
        if (ctx.file) {
          const context = getEntityFileContext("worker");
          if (!context) throw new Error("Worker files are not available");
          if (!userId) throw new Error("Not authenticated");
          const saved = await uploadEntityAttachment({ context, entityId: workerId, file: ctx.file, uploadedBy: userId,
            typeId: SSN_DOCUMENT_FILE_TYPE.id, name: `SSN document (upload row ${row.rowIndex + 1})` });
          documentFileId = (saved as { id: string }).id;
        }
        scenario = "B";
        result = storedDecision(r.decision, documentFileId);
        if (!staff) {
          result = {
            ...result,
            replaceSsn: false,
            recordSystemId: { kind: "reported_unconfirmed" },
            ...(documentFileId ? { documentFileId } : {}),
          };
          documentAttached = !!documentFileId;
          explicitReviewReason = EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON;
        }
      } else {
        throw refused(`Unknown action "${String(input.action)}"`);
      }

      // Staff decide: the review item is resolved. An employer's choice keeps
      // the item open for the fund, but the employer is no longer waiting.
      await saveRowDecision(ctx, scan.completedAt, row.rowIndex, async (decisions, freshRow, current) => {
        // Re-checked on the current upload: another person may have decided
        // this row since the page loaded.
        if (current?.kind === "review_resolved") throw refused("The fund already resolved this row");
        if (!staff && current) throw refused("This row was already decided. Reload to see the decision.");
        // Staff decide: the review item is resolved. An employer's choice keeps
        // the item open for the fund, but the employer is no longer waiting.
        if (freshRow.reviewItemId) {
          if (staff) {
            const same = result.action === freshRow.provisional.action && result.workerId === freshRow.provisional.workerId && scenario === freshRow.scenario;
            await ctx.storage.workerIdentityReview.resolve(freshRow.reviewItemId, { status: same ? "confirmed" : "changed",
              resolvedBy: userId, decision: input.action! });
          } else {
            const patch: Record<string, unknown> = {};
            if (employerAcknowledgment) patch.employerAcknowledgment = employerAcknowledgment;
            if (explicitReviewReason) {
              patch.reason = explicitReviewReason;
              patch.reviewReason = explicitReviewReason;
            }
            if (typeof documentAttached === "boolean") {
              patch.documentAttached = documentAttached;
              patch.documentFileId = result.documentFileId ?? null;
            }
            if (Object.keys(patch).length > 0 && typeof ctx.storage.workerIdentityReview.updateOpenProvisional === "function") {
              await ctx.storage.workerIdentityReview.updateOpenProvisional(freshRow.reviewItemId, patch, false);
            } else {
              await ctx.storage.workerIdentityReview.setEmployerWaiting(freshRow.reviewItemId, false);
            }
          }
        }
        const computedReviewReason = explicitReviewReason
          ?? (leavesSsnQuestion(result) || (scenario === "B" && !result.replaceSsn)
            ? ssnQuestionReviewReason(scenario, freshRow.reviewReason)
            : freshRow.reviewReason);
        decisions[key] = {
          kind: input.action as StoredDecision["kind"],
          result,
          scenario,
          // A staff decision is the review. An employer's choice stays open for
          // the fund, and Process turns the stopped item into a posted one.
          // A staff decision answers "which worker" only: a reported SSN saved
          // unconfirmed still leaves an SSN review item for the fund.
          openReview: explicitOpenReview !== undefined ? explicitOpenReview : (!staff || leavesSsnQuestion(result)),
          reviewReason: computedReviewReason,
          rowKey: freshRow.rowKey,
          mode: scan.mode,
          decidedBy: userId,
          byStaff: staff,
          decidedAt: new Date().toISOString(),
          ...(employerAcknowledgment ? { employerAcknowledgment } : {}),
          ...(typeof documentAttached === "boolean" ? { documentAttached } : {}),
          ...(sameFileTargetRowIndex !== null ? { sameFileTargetRowIndex } : {}),
          ...(notDuplicateWithRowIndex !== null ? { notDuplicateWithRowIndex } : {}),
          ...((sameFileTargetRowIndex !== null || notDuplicateWithRowIndex !== null) && sameFileTargetRowKey
            ? { sameFileTargetRowKey }
            : {}),
        };
        return true;
      });

      // Item 4: log confirmation of a match on an Incorrectly reported SSN on the worker.
      if (confirmedIncorrectSsn && result.workerId) {
        const confirmedAt = new Date().toISOString();
        storageLogger.info("Confirmed match on Incorrectly reported SSN", {
          module: "workers.identity-review",
          operation: "confirmIncorrectlyReportedSsn",
          entity_id: result.workerId,
          host_entity_id: result.workerId,
          user_id: actor.userId,
          user_email: actor.userEmail,
          description: `${actor.userName ?? actor.userEmail ?? actor.userId ?? "unknown"} confirmed upload row ${row.rowIndex + 1} (reported SSN ending ${last4(p.padded) ?? "????"}) belongs to this worker despite matching an Incorrectly reported SSN`,
          meta: {
            wizardId: ctx.wizardId,
            rowIndex: row.rowIndex,
            employerId: ctx.wizard.entityId ?? null,
            uploadedSsnLast4: last4(p.padded),
            confirmedBy: actor.userId,
            confirmedByEmail: actor.userEmail,
            confirmedByName: actor.userName,
            confirmedAt,
          },
        });
      }

      // Scenario A strong acknowledgment: also record actor and timestamp on
      // the worker's log (never logging full SSN digits).
      if (employerAcknowledgment && result.workerId) {
        storageLogger.info("Employer acknowledged Scenario A SSN mismatch", {
          module: "workers.identity-review",
          operation: "employerAcknowledgment",
          entity_id: result.workerId,
          host_entity_id: result.workerId,
          user_id: employerAcknowledgment.userId,
          user_email: employerAcknowledgment.userEmail,
          description: `Employer user ${employerAcknowledgment.userName ?? employerAcknowledgment.userEmail ?? employerAcknowledgment.userId ?? "unknown"} acknowledged Scenario A SSN mismatch (uploaded SSN ending ${last4(p.padded) ?? "????"}) on upload row ${row.rowIndex + 1} at ${employerAcknowledgment.acknowledgedAt}`,
          meta: {
            wizardId: ctx.wizardId,
            rowIndex: row.rowIndex,
            employerId: ctx.wizard.entityId ?? null,
            reviewItemId: row.reviewItemId ?? null,
            uploadedSsnLast4: last4(p.padded),
            acknowledgedBy: employerAcknowledgment.userId,
            acknowledgedByEmail: employerAcknowledgment.userEmail,
            acknowledgedByName: employerAcknowledgment.userName,
            acknowledgedAt: employerAcknowledgment.acknowledgedAt,
          },
        });
      }
      return { data: {} };
    },
  };
}
