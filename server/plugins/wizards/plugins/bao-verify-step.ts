import { createHash } from "node:crypto";
import type { WizardStepContext, WizardStepHandler } from "../types";
import type { BaoMonthlyHoursWizard } from "../engine/types/bao_monthly_hours";
import {
  HELD_FOR_REVIEW_MESSAGE,
  SSN_DIFFERENT_PERSON_MESSAGE,
  VERIFY_DECISIONS,
  VERIFY_SCAN_VERSION,
  decisionFor,
  maskSsnDigits,
  outstandingRows,
  readDecisions,
  readScan,
  verifyBlockingEnabledFresh,
  verifyProcessBlocker,
  type StoredDecision,
  type VerifyDecision,
  type VerifyLevel,
  type VerifyMatch,
  type VerifyRow,
  type VerifyScan,
} from "../engine/types/bao-verify-workers";
import {
  compareBirthDates,
  compareNames,
  indexableNameTokens,
  normalizeIdentity,
  scoreWorkerMatch,
  ssnBlockingKeys,
  type NormalizedIdentity,
} from "../../../services/worker-match";
import { reviewItemCandidates, type IdentityReviewCandidate } from "../../../storage/workers/identity-review";
import { checkAccessInline } from "../../../services/access-policy-evaluator";
import { getEffectiveUser } from "../../../modules/masquerade";

/**
 * BAO monthly hours "Verify Workers" step (duplicate-worker spec, Part D).
 *
 * The scan checks EVERY row: a row whose SSN is new runs the match library
 * against all workers; a row whose SSN is on file is compared with the
 * worker who holds that SSN; and rows of the same file are compared with
 * each other. What it stores is documented in bao-verify-workers.ts — never
 * another worker's name, SSN or date of birth, because the employer who owns
 * the upload can read the wizard's data.
 *
 * With blocking on (workerMatch.uploadMode = stop_and_resolve), a row matching a
 * worker this employer does not report is held for fund review, every match
 * needs a decision and Process refuses until they are made. With it off,
 * matches are warnings and unreviewed rows are processed as before.
 */

/** In-file comparison skips any block shared by more rows than this (e.g. a common DOB). */
const IN_FILE_BLOCK_CAP = 200;

const LEVEL_RANK: Record<VerifyLevel, number> = { strong: 0, medium: 1 };

function strongest(levels: VerifyLevel[]): VerifyLevel {
  return levels.some((l) => l === "strong") ? "strong" : "medium";
}

function rowKeyOf(padded: string | null, given: string | null, family: string | null, dob: string | null): string {
  return createHash("sha256").update(JSON.stringify([padded, given, family, dob])).digest("hex").slice(0, 16);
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

async function isStaff(ctx: WizardStepContext): Promise<boolean> {
  try {
    return (await checkAccessInline(ctx.req, "staff")).granted;
  } catch {
    return false;
  }
}

async function actorId(ctx: WizardStepContext): Promise<string | null> {
  const { dbUser } = await getEffectiveUser((ctx.req as any).session ?? {}, (ctx.req as any).user);
  return dbUser?.id ?? null;
}

/** The choices one viewer has on one row. `reviewCandidateIds` are a held row's queue candidates. */
function choicesFor(row: VerifyRow, staff: boolean, blocking: boolean): VerifyDecision[] {
  const dbMatches = row.matches.filter((m) => m.workerId);
  if (row.held && !staff) return [];
  if (row.kind === "known_ssn") {
    const visible = staff || dbMatches.some((m) => m.reportedByEmployer);
    return visible ? ["use_existing", "remove"] : ["remove"];
  }
  if (row.held) return ["use_existing", "ssn_changed", "create_new", "remove"];
  const hasVisibleWorker = dbMatches.some((m) => staff || m.reportedByEmployer);
  const out: VerifyDecision[] = [];
  if (hasVisibleWorker) out.push("use_existing", "ssn_changed");
  if (staff || !(blocking && row.level === "strong")) out.push("create_new");
  out.push("remove");
  return out;
}

export function buildVerifyStep(engine: BaoMonthlyHoursWizard): WizardStepHandler {
  return {
    id: "verify",
    name: "Verify New Workers",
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
      // With blocking on, the step stays open while a row needs a decision.
      return verifyProcessBlocker(data) ? "in_progress" : "completed";
    },

    run: async (ctx: WizardStepContext) => {
      const { mappedRows, wizard } = await engine.loadMappedRows(ctx.wizardId);
      const employerId = wizard.entityId ?? null;
      const blocking = await verifyBlockingEnabledFresh();
      const prior = (wizard.data as any) || {};
      const priorScan = readScan(prior);
      const priorDecisions = readDecisions(prior);

      const parsed: ParsedRow[] = [];
      for (let i = 0; i < mappedRows.length; i++) {
        const row = mappedRows[i];
        const digits = (row.ssn?.toString().trim() || "").replace(/\D/g, "");
        const padded = digits.length > 0 && digits.length <= 9 ? digits.padStart(9, "0") : null;
        const firstName = row.firstName?.toString().trim() || null;
        const lastName = row.lastName?.toString().trim() || null;
        let dateOfBirth: string | null = null;
        const rawDob = row.dateOfBirth?.toString().trim();
        if (rawDob) {
          try { dateOfBirth = (engine as any).parseDate(rawDob) ?? null; } catch { dateOfBirth = null; }
        }
        parsed.push({ rowIndex: i, padded, firstName, lastName, dateOfBirth, raw: row,
          identity: normalizeIdentity({ given: firstName, family: lastName, ssn: padded, birthDate: dateOfBirth }) });
      }

      const existingBySsn = await ctx.storage.workers.getWorkersBySSNs(
        parsed.map((p) => p.padded).filter((s): s is string => !!s));
      const ssnWorkerIds = [...new Set([...existingBySsn.values()].map((w) => w.id))];
      const ssnIdentities = await ctx.storage.workerIdentityReview.loadWorkerIdentities(ssnWorkerIds);

      // Per-row matches (database and in-file), before employer visibility.
      const dbMatches = new Map<number, VerifyMatch[]>();
      const fileMatches = new Map<number, VerifyMatch[]>();
      const kindOf = new Map<number, "new_ssn" | "known_ssn">();
      const ssnWorkerOf = new Map<number, string>();
      const cache = new Map<string, VerifyMatch[]>();
      for (let n = 0; n < parsed.length; n++) {
        const p = parsed[n];
        if (n % 50 === 0) void ctx.reportProgress(Math.min(90, Math.round((n / Math.max(1, parsed.length)) * 90)));
        if (!p.padded) continue;
        const existing = existingBySsn.get(p.padded);
        if (existing) {
          kindOf.set(p.rowIndex, "known_ssn");
          ssnWorkerOf.set(p.rowIndex, existing.id);
          const ident = ssnIdentities.get(existing.id);
          if (!ident) continue;
          const theirs = normalizeIdentity({ given: ident.given, middle: ident.middle, family: ident.family,
            ssn: ident.ssn, birthDate: ident.birthDate });
          const name = compareNames(p.identity, theirs);
          const dob = compareBirthDates(p.identity.birthDate, theirs.birthDate);
          if (name === "none" && dob !== "exact" && dob !== "missing") {
            dbMatches.set(p.rowIndex, [{ workerId: existing.id, level: "strong", name, ssn: "exact", dob,
              reportedByEmployer: false, reasons: [SSN_DIFFERENT_PERSON_MESSAGE] }]);
          }
          continue;
        }
        kindOf.set(p.rowIndex, "new_ssn");
        const cacheKey = JSON.stringify([p.padded, p.firstName, p.lastName, p.dateOfBirth]);
        let found = cache.get(cacheKey);
        if (!found) {
          const candidates = await ctx.storage.workers.findWorkerMatchCandidates(
            { given: p.firstName, family: p.lastName, ssn: p.padded, birthDate: p.dateOfBirth },
            { scope: "all" },
          );
          // An exact hit on a worker's Previous / Incorrectly reported SSN or
          // Alternate Tax ID scores `same_worker` (v2: attach automatically).
          // Processing still resolves rows by actual SSN only, so until the v2
          // Verify step attaches them, surface the hit as a Strong match:
          // otherwise the row would silently create a second worker.
          found = candidates
            .filter((c) => c.score.level === "strong" || c.score.level === "medium"
              || (c.score.level === "same_worker" && c.score.ssnSource !== "actual"))
            .map((c) => ({ workerId: c.workerId,
              level: (c.score.level === "same_worker" ? "strong" : c.score.level) as VerifyLevel,
              name: c.score.name, ssn: c.score.ssn, dob: c.score.dob, reportedByEmployer: false,
              reasons: c.score.reasons.employer }));
          cache.set(cacheKey, found);
        }
        if (found.length) dbMatches.set(p.rowIndex, found.map((m) => ({ ...m })));
      }

      // In-file: rows with different SSNs that look like the same person.
      // The match is attached to the later new-SSN row (or the earlier one
      // when only it is new); two known SSNs are an existing-data question.
      const blocks = new Map<string, number[]>();
      const addBlock = (key: string, idx: number) => {
        const list = blocks.get(key);
        if (list) list.push(idx); else blocks.set(key, [idx]);
      };
      parsed.forEach((p, idx) => {
        if (!p.padded) return;
        if (p.identity.birthDate) addBlock(`d:${p.identity.birthDate}`, idx);
        for (const k of ssnBlockingKeys(p.identity.ssn)) addBlock(`s:${k}`, idx);
        for (const t of indexableNameTokens(p.identity.tokens)) addBlock(`n:${t}`, idx);
      });
      const compared = new Set<string>();
      for (const members of blocks.values()) {
        if (members.length < 2 || members.length > IN_FILE_BLOCK_CAP) continue;
        for (let x = 0; x < members.length; x++) {
          for (let y = x + 1; y < members.length; y++) {
            const a = parsed[members[x]];
            const b = parsed[members[y]];
            if (a.padded === b.padded) continue;
            const pairKey = `${a.rowIndex}:${b.rowIndex}`;
            if (compared.has(pairKey)) continue;
            compared.add(pairKey);
            const aNew = kindOf.get(a.rowIndex) === "new_ssn";
            const bNew = kindOf.get(b.rowIndex) === "new_ssn";
            if (!aNew && !bNew) continue;
            const score = scoreWorkerMatch(b.identity, a.identity);
            if (score.level !== "strong" && score.level !== "medium") continue;
            const [target, other] = bNew ? [b, a] : [a, b];
            const match: VerifyMatch = { rowIndex: other.rowIndex, level: score.level, name: score.name,
              ssn: score.ssn, dob: score.dob, reportedByEmployer: true,
              reasons: [`Another row in this file (row ${other.rowIndex + 1}): ${score.reasons.employer[0]}`] };
            const list = fileMatches.get(target.rowIndex);
            if (list) list.push(match); else fileMatches.set(target.rowIndex, [match]);
          }
        }
      }

      // Which matched workers this employer reports (has ever posted hours for).
      const matchedIds = [...new Set([...dbMatches.values()].flat().map((m) => m.workerId!))];
      const reported = employerId
        ? await ctx.storage.workerIdentityReview.workersReportedByEmployer(employerId, matchedIds)
        : new Set<string>();

      const rows: VerifyRow[] = [];
      const keptDecisions: Record<string, StoredDecision> = {};
      const heldRowIndexes: number[] = [];
      for (const p of parsed) {
        const db = (dbMatches.get(p.rowIndex) ?? []).map((m) => ({ ...m, reportedByEmployer: reported.has(m.workerId!) }));
        const inFile = fileMatches.get(p.rowIndex) ?? [];
        const all = [...db, ...inFile].sort((x, y) => LEVEL_RANK[x.level] - LEVEL_RANK[y.level]);
        if (all.length === 0) continue;
        const held = blocking && db.some((m) => !m.reportedByEmployer);
        const row: VerifyRow = {
          rowIndex: p.rowIndex,
          rowKey: rowKeyOf(p.padded, p.firstName, p.lastName, p.dateOfBirth),
          kind: kindOf.get(p.rowIndex) ?? "new_ssn",
          ssnMasked: maskSsnDigits(p.padded ?? ""),
          firstName: p.firstName,
          lastName: p.lastName,
          dateOfBirth: p.dateOfBirth,
          level: strongest(all.map((m) => m.level)),
          ...(ssnWorkerOf.has(p.rowIndex) ? { ssnWorkerId: ssnWorkerOf.get(p.rowIndex) } : {}),
          // Held rows keep no candidate in the wizard: ids live on the review item.
          matches: held ? [] : all,
          held,
        };

        // Keep a prior decision only for the same row identity and a still-offered worker.
        const priorDecision = priorDecisions[String(p.rowIndex)];
        const allowedIds = new Set([...db.map((m) => m.workerId!), ...(row.ssnWorkerId ? [row.ssnWorkerId] : [])]);
        const keep = priorDecision && priorDecision.rowKey === row.rowKey &&
          (!priorDecision.workerId || allowedIds.has(priorDecision.workerId));
        if (keep) keptDecisions[String(p.rowIndex)] = priorDecision;

        if (held) {
          const priorRow = priorScan?.rows.find((r) => r.rowIndex === p.rowIndex && r.rowKey === row.rowKey);
          if (keep && priorRow?.reviewItemId) {
            // Already decided by staff: the resolved review item stands.
            row.reviewItemId = priorRow.reviewItemId;
          } else {
            const candidates: IdentityReviewCandidate[] = db.map((m) => ({ workerId: m.workerId!, level: m.level,
              name: m.name, ssn: m.ssn, dob: m.dob }));
            row.reviewItemId = await ctx.storage.workerIdentityReview.holdUploadRow({
              wizardId: ctx.wizardId, rowIndex: p.rowIndex, employerId, payload: p.raw, candidates });
            heldRowIndexes.push(p.rowIndex);
          }
        }
        rows.push(row);
      }
      await ctx.storage.workerIdentityReview.withdrawStaleForWizard(ctx.wizardId, heldRowIndexes);

      const scan: VerifyScan = {
        version: VERIFY_SCAN_VERSION,
        blocking,
        checkedRows: parsed.length,
        rows,
        completedAt: new Date().toISOString(),
      };
      // Decisions change what Preview shows, so a rescan stales it.
      return { data: { verifyNewWorkers: scan, newWorkerDecisions: keptDecisions, previewResults: null } };
    },

    getData: async (ctx: WizardStepContext) => {
      const data = (ctx.wizard.data as any) || {};
      const staff = await isStaff(ctx);
      const blocking = await verifyBlockingEnabledFresh();
      const scan = readScan(data);
      const base = { viewer: staff ? "staff" : "employer", blocking, processBlocker: verifyProcessBlocker(data, blocking) ?? null };
      if (!scan) return { ...base, scan: null, outdated: !!data.verifyNewWorkers };
      const decisions = readDecisions(data);

      // Staff: held rows' candidates come from their review items.
      const heldCandidates = new Map<number, IdentityReviewCandidate[]>();
      if (staff) {
        for (const row of scan.rows) {
          if (!row.held || !row.reviewItemId) continue;
          const item = await ctx.storage.workerIdentityReview.getById(row.reviewItemId);
          if (item) heldCandidates.set(row.rowIndex, reviewItemCandidates(item));
        }
      }
      // Identities: every matched worker for staff; reported ones only for employers.
      const wanted = new Set<string>();
      for (const row of scan.rows) {
        for (const m of row.matches) if (m.workerId && (staff || m.reportedByEmployer)) wanted.add(m.workerId);
        for (const c of heldCandidates.get(row.rowIndex) ?? []) wanted.add(c.workerId);
      }
      const identities = await ctx.storage.workerIdentityReview.loadWorkerIdentities([...wanted]);
      const last4 = (ssn: string | null) => {
        const d = (ssn || "").replace(/\D/g, "");
        return d.length >= 4 ? d.slice(-4) : null;
      };

      const rows = scan.rows.map((row) => {
        const decision = decisionFor(row, decisions);
        const sourceMatches: VerifyMatch[] = row.held && staff
          ? (heldCandidates.get(row.rowIndex) ?? []).map((c) => ({ workerId: c.workerId, level: c.level as VerifyLevel,
            name: c.name, ssn: c.ssn, dob: c.dob, reportedByEmployer: false, reasons: [] }))
          : row.matches;
        let hiddenMatches = false;
        const matches = [] as Array<Record<string, unknown>>;
        for (const m of sourceMatches) {
          if (m.rowIndex !== undefined) {
            matches.push({ key: `row:${m.rowIndex}`, rowIndex: m.rowIndex, level: m.level, reasons: m.reasons });
            continue;
          }
          if (!staff && !m.reportedByEmployer) { hiddenMatches = true; continue; }
          const ident = identities.get(m.workerId!);
          const name = ident ? (ident.displayName || [ident.given, ident.family].filter(Boolean).join(" ") || null) : null;
          if (staff) {
            const reasons = m.reasons.length ? [...m.reasons] : [];
            if (ident?.ssn && last4(ident.ssn)) reasons.push(`Existing worker's SSN ends ${last4(ident.ssn)}`);
            matches.push({ key: `worker:${m.workerId}`, workerId: m.workerId, level: m.level, name,
              siriusId: ident?.siriusId ?? null, birthDate: ident?.birthDate ?? null, ssnLast4: last4(ident?.ssn ?? null),
              reportedByEmployer: m.reportedByEmployer, nameLevel: m.name, ssnLevel: m.ssn, dobLevel: m.dob, reasons });
          } else {
            // Employer: a worker they report — name and SSN last 4 only.
            matches.push({ key: `worker:${m.workerId}`, workerId: m.workerId, level: m.level, name,
              ssnLast4: last4(ident?.ssn ?? null), reasons: m.reasons });
          }
        }
        return {
          rowIndex: row.rowIndex,
          kind: row.kind,
          ssnMasked: row.ssnMasked,
          firstName: row.firstName,
          lastName: row.lastName,
          dateOfBirth: row.dateOfBirth,
          level: row.held && !staff ? null : row.level,
          held: row.held,
          heldMessage: row.held ? HELD_FOR_REVIEW_MESSAGE : null,
          ...(staff && row.reviewItemId ? { reviewItemId: row.reviewItemId } : {}),
          message: row.kind === "known_ssn" && (staff || !hiddenMatches) ? SSN_DIFFERENT_PERSON_MESSAGE
            : hiddenMatches ? HELD_FOR_REVIEW_MESSAGE.split(".")[0] + "." : null,
          matches,
          hiddenMatches,
          choices: choicesFor(row, staff, blocking),
          decision: decision ? { decision: decision.decision, workerId: decision.workerId ?? null,
            decidedAt: decision.decidedAt, ssnChangePending: !!decision.ssnChangePending } : null,
        };
      });
      return {
        ...base,
        scan: { checkedRows: scan.checkedRows, completedAt: scan.completedAt, blocking: scan.blocking },
        outstanding: outstandingRows(data),
        rows,
      };
    },

    submit: async (ctx: WizardStepContext) => {
      const input = ctx.input as { decisions?: Record<string, { decision?: string; workerId?: string | null } | null> };
      const submitted = input.decisions;
      if (!submitted || typeof submitted !== "object") throw new Error("A decisions object is required");
      const data = (ctx.wizard.data as any) || {};
      const scan = readScan(data);
      if (!scan) throw new Error("Run Verify Workers before submitting decisions");
      const staff = await isStaff(ctx);
      const blocking = await verifyBlockingEnabledFresh();
      const userId = await actorId(ctx);
      const merged: Record<string, StoredDecision> = { ...readDecisions(data) };

      for (const [key, value] of Object.entries(submitted)) {
        const row = scan.rows.find((r) => String(r.rowIndex) === key);
        if (!row) throw new Error("Decision submitted for a row not in the Verify Workers results");
        if (value === null) {
          if (row.held && !staff) throw new Error("This row was sent to the fund for review");
          delete merged[key];
          continue;
        }
        const decision = value?.decision as VerifyDecision;
        if (!VERIFY_DECISIONS.includes(decision)) {
          throw new Error(`Invalid decision "${String(value?.decision)}"`);
        }
        const allowed = choicesFor(row, staff, blocking);
        if (!allowed.includes(decision)) {
          if (row.held && !staff) throw new Error("This row was sent to the fund for review");
          if (decision === "create_new" && row.level === "strong") {
            throw new Error("A Strong match cannot be submitted as a new worker. Choose the existing worker or remove the row.");
          }
          throw new Error(`"${decision}" is not available for row ${row.rowIndex + 1}`);
        }
        let workerId: string | null = null;
        if (decision === "use_existing" || decision === "ssn_changed") {
          workerId = typeof value?.workerId === "string" ? value.workerId : null;
          const offered = new Set<string>();
          if (row.kind === "known_ssn" && row.ssnWorkerId) offered.add(row.ssnWorkerId);
          for (const m of row.matches) if (m.workerId && (staff || m.reportedByEmployer)) offered.add(m.workerId);
          if (row.held && staff && row.reviewItemId) {
            const item = await ctx.storage.workerIdentityReview.getById(row.reviewItemId);
            for (const c of reviewItemCandidates(item)) offered.add(c.workerId);
          }
          if (!workerId || !offered.has(workerId)) throw new Error("Choose one of the matched workers shown for this row");
        }
        if (row.held && row.reviewItemId) {
          // Staff deciding a held row resolves its review item.
          await ctx.storage.workerIdentityReview.resolveHeldRow(row.reviewItemId, decision, userId);
        }
        merged[key] = {
          decision,
          ...(workerId ? { workerId } : {}),
          rowKey: row.rowKey,
          decidedBy: userId,
          decidedAt: new Date().toISOString(),
          ...(decision === "ssn_changed" ? { ssnChangePending: true } : {}),
        };
      }
      // Decisions change what Preview shows (posted worker, held/removed rows).
      return { data: { newWorkerDecisions: merged, previewResults: null } };
    },
  };
}
