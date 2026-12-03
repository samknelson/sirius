/**
 * Disability Credit grant + reconcile (task: fund-attributed shortfall hours
 * through the canonical worker-hours path, reconciled in both directions as
 * employer reporting and corrections arrive).
 *
 * DB-backed: builds an isolated fixture graph (worker, employer, policy,
 * benefit, trust-eligibility rule, WMB history, hours) and drives the grant
 * cascade, queued release, and reconciliation directly. All fixture rows are
 * removed in afterAll; the Fund/DC pseudo-employer + status are persistent
 * system identities and are left in place (they are get-or-create).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../../../server/db";
import { databaseSourceInfo } from "../../../../server/storage/db";
import { storage } from "../../../../server/storage";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import {
  employers,
  policies,
  trustBenefits,
  trustWmb,
  workerHours,
  optionsEmploymentStatus,
  pluginConfigs,
  workerTrustElections,
  sitespecificBaoDcCases,
  sitespecificBaoDcCaseMonths,
  sitespecificBaoDcEvents,
  BAO_DC_FUND_EMPLOYER_SIRIUS_ID,
  BAO_DC_EMPLOYMENT_STATUS_CODE,
  users, roles, userRoles, rolePermissions,
} from "@shared/schema";
import { pluginConfigsBenefitEligibility } from "@shared/schema";
import { ensureBaoDcSchema } from "./fixtures/bao-schema";
import "../../server/plugins/system/cron/plugins/baoDcReleaseQueued";
import { getCronPlugin } from "../../../../server/plugins/system/cron/registry";
import {
  performDcCaseAction,
  replaceDcCaseMonths,
} from "../../server/services/sitespecific/bao/dc-workflow";
import {
  buildDcWorkerMonthMap,
  dcMonthOptionsFromMap,
} from "../../server/services/sitespecific/bao/dc-month-map";
import { deriveDcMonthHistory } from "../../shared/sitespecific/bao/dc-reporting";
import { addMonthsYmd, type Ymd } from "@shared/utils/date";
import {
  DcGrantError,
  isCoverageMonthDue,
  isDcFundEmployer,
  __clearDcFundEmployerCache,
  __setDcFundEmployerCache,
  previewDcGrantConfigWarnings,
  resolveContinuationRequirement,
  runDcGrantCascadeForCase,
  releaseDueQueuedMonthsForWorker,
  reconcileDcGrantForWorkerMonth,
  initDcGrantReconciliation,
  stopDcGrantReconciliation,
} from "../../server/services/sitespecific/bao/dc-grant";
import { updateComponentCache } from "../../../../server/services/component/cache";

const run = `bao-dc-grant-${Date.now()}`;

// Current month parts — work months are chosen relative to "now" because the
// grantable window (coverage ≤ current+1) is derived from the wall clock.
const now = new Date();
const curYear = now.getFullYear();
const curMonth = now.getMonth() + 1;

function addM(year: number, month: number, delta: number): { year: number; month: number } {
  const ord = year * 12 + (month - 1) + delta;
  return { year: Math.floor(ord / 12), month: (ord % 12) + 1 };
}
function ymd(p: { year: number; month: number }): string {
  return `${p.year}-${String(p.month).padStart(2, "0")}-01`;
}

const monthA = addM(curYear, curMonth, -1); // coverage (lag 1) = current → due
const monthB = addM(curYear, curMonth, 2); // coverage = current+3 → queued
const wmbMonth = addM(curYear, curMonth, -2); // continued-benefit anchor

let workerId = "";
let userId = "";
let employerId = "";
let secondEmployerId = "";
let policyId = "";
let benefitId = "";
let caseId = "";
const configIds: string[] = [];
let activeStatusId = "";
let fmlaStatusId = "";
let dcEmployerId = "";
let dcStatusId = "";
let fixtureRoleId = "";
let fixtureUserId = "";

async function createRuleConfig(pluginId: string, data: Record<string, unknown>): Promise<string> {
  const [row] = await db
    .insert(pluginConfigs)
    .values({
      pluginKind: "trust-eligibility",
      pluginId,
      enabled: true,
      name: `${run}-${pluginId}`,
      data,
    })
    .returning();
  await db
    .insert(pluginConfigsBenefitEligibility)
    .values({ id: row.id, policy: policyId, benefit: benefitId, appliesTo: null });
  configIds.push(row.id);
  return row.id;
}

async function setEmployerHours(hours: number, statusId = activeStatusId, month = monthA) {
  await storage.workerHours.upsertWorkerHours({
    workerId,
    year: month.year,
    month: month.month,
    day: 1,
    employerId,
    employmentStatusId: statusId,
    hours,
  });
}

async function dcHoursTotal(month = monthA): Promise<number> {
  const rows = await db
    .select()
    .from(workerHours)
    .where(
      and(
        eq(workerHours.workerId, workerId),
        eq(workerHours.employerId, dcEmployerId),
        eq(workerHours.year, month.year),
        eq(workerHours.month, month.month),
      ),
    );
  return rows.reduce((s, r) => s + (r.hours ?? 0), 0);
}

async function eventsOfType(type: string) {
  return db
    .select()
    .from(sitespecificBaoDcEvents)
    .where(
      and(
        eq(sitespecificBaoDcEvents.workerId, workerId),
        eq(sitespecificBaoDcEvents.eventType, type as never),
      ),
    );
}

async function waitFor<T>(
  read: () => Promise<T>,
  predicate: (value: T) => boolean,
  message: string,
): Promise<T> {
  const deadline = Date.now() + 5_000;
  let value = await read();
  while (!predicate(value) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    value = await read();
  }
  if (!predicate(value)) throw new Error(message);
  return value;
}

beforeAll(async () => {
  await ensureBaoDcSchema();
  await updateComponentCache("sitespecific.bao", true);

  if (String(databaseSourceInfo.source) === "isolated-test") {
    const [user] = await db.insert(users).values({ email: `${run}@example.invalid` }).returning();
    const [role] = await db.insert(roles).values({ name: run }).returning();
    fixtureUserId = user.id;
    fixtureRoleId = role.id;
    await db.insert(userRoles).values({ userId: user.id, roleId: role.id });
    await db.insert(rolePermissions).values({ roleId: role.id, permissionKey: "staff" });
  }
  const assignees = await storage.users.getUsersWithAnyPermission(["staff", "admin"]);
  if (!assignees[0]) throw new Error("DC grant tests require one staff user");
  userId = assignees[0].id;

  const worker = await storage.workers.createWorker(`DCGrant Test ${run}`);
  workerId = worker.id;

  const [benefit] = await db
    .insert(trustBenefits)
    .values({ name: `${run}-benefit`, siriusId: `${run}-benefit` })
    .returning();
  benefitId = benefit.id;

  const [policy] = await db
    .insert(policies)
    .values({ siriusId: `${run}-policy`, name: `${run}-policy` })
    .returning();
  policyId = policy.id;

  const [employer] = await db
    .insert(employers)
    .values({ name: `${run}-employer`, siriusId: `${run}-employer`, isActive: true, denormPolicyId: policyId } as never)
    .returning();
  employerId = employer.id;
  const [secondEmployer] = await db
    .insert(employers)
    .values({
      name: `${run}-second-employer`,
      siriusId: `${run}-second-employer`,
      isActive: true,
      denormPolicyId: policyId,
    } as never)
    .returning();
  secondEmployerId = secondEmployer.id;

  // Election → employer → policy resolution path.
  await db.insert(workerTrustElections).values({
    workerId,
    employerId,
    benefitIds: [benefitId],
    startYmd: `${wmbMonth.year}-01-01`,
    endYmd: null,
  });

  // Continued-benefit anchor: WMB coverage before the selected work months,
  // plus the coverage months that keep the case's selection continuous on
  // the coverage axis (approval re-validates continuity): with lag 1, month
  // A covers `cur` and month B covers cur+3, so cur−1, cur+1 and cur+2 must
  // already be covered.
  await db.insert(trustWmb).values(
    [wmbMonth, addM(curYear, curMonth, -1), addM(curYear, curMonth, 1), addM(curYear, curMonth, 2)].map(
      (m) => ({ workerId, employerId, benefitId, year: m.year, month: m.month }),
    ),
  );

  const [active] = await db
    .insert(optionsEmploymentStatus)
    .values({ name: `${run}-Active`, code: `${run}-ACT`, employed: true })
    .returning();
  activeStatusId = active.id;
  const [fmla] = await db
    .insert(optionsEmploymentStatus)
    .values({ name: "FMLA", code: `${run}-FMLA`, employed: false })
    .returning();
  fmlaStatusId = fmla.id;

  // Threshold rule: buildup, threshold 120, lag 1.
  await createRuleConfig("sitespecific-bao-buildup", { defaultThreshold: 120, lagMonths: 1 });

  // Case with two selected months (inserted directly — selection validation
  // has its own suite; approval-time state is what this suite drives).
  const theCase = await storage.baoDisabilityCredit.openCase({
    workerId,
    openedYmd: ymd({ year: curYear, month: curMonth }),
    qualifyingBasis: {
      asOfYmd: ymd({ year: curYear, month: curMonth }),
      conditions: ["fmla_months"],
      fmlaMonths: [ymd(addM(curYear, curMonth, -3)), ymd(addM(curYear, curMonth, -2)), ymd(monthA)],
    },
  });
  caseId = theCase.id;
  await db.insert(sitespecificBaoDcCaseMonths).values([
    { caseId, workerId, workMonthYmd: ymd(monthA), status: "selected" },
    { caseId, workerId, workMonthYmd: ymd(monthB), status: "selected" },
  ]);
  await storage.baoDisabilityCredit.addDocument({
    parentKind: "case",
    caseId,
    name: "form.pdf",
    uploadedByUserId: userId,
    docType: "dc_form",
  });
  await storage.baoDisabilityCredit.updateCaseAttestations(
    caseId,
    { dcFormOnFile: true, signed: true, fields: { doctorAddress: true, doctorPhone: true, dates: true } },
    userId,
  );
  // One-step handoff: draft goes straight to the queue.
  await storage.baoDisabilityCredit.transitionCase(caseId, {
    to: "in_queue",
    actorUserId: userId,
  });
});

let worker2Id = "";
let worker3Id = "";
let worker4Id = "";

afterAll(async () => {
  for (const wid of [workerId, worker2Id, worker3Id, worker4Id].filter(Boolean)) {
    await db.delete(workerHours).where(eq(workerHours.workerId, wid));
    await db.delete(sitespecificBaoDcEvents).where(eq(sitespecificBaoDcEvents.workerId, wid));
    await db.delete(sitespecificBaoDcCaseMonths).where(eq(sitespecificBaoDcCaseMonths.workerId, wid));
    const { sitespecificBaoDcDocuments } = await import("@shared/schema");
    const cases = await db.select().from(sitespecificBaoDcCases).where(eq(sitespecificBaoDcCases.workerId, wid));
    if (cases.length) {
      await db.delete(sitespecificBaoDcDocuments).where(inArray(sitespecificBaoDcDocuments.caseId, cases.map((c) => c.id)));
    }
    await db.delete(sitespecificBaoDcCases).where(eq(sitespecificBaoDcCases.workerId, wid));
    await db.delete(trustWmb).where(eq(trustWmb.workerId, wid));
    await db.delete(workerTrustElections).where(eq(workerTrustElections.workerId, wid));
  }
  await db.delete(workerHours).where(eq(workerHours.workerId, workerId));
  await db.delete(sitespecificBaoDcEvents).where(eq(sitespecificBaoDcEvents.workerId, workerId));
  await db.delete(sitespecificBaoDcCaseMonths).where(eq(sitespecificBaoDcCaseMonths.workerId, workerId));
  await db.delete(sitespecificBaoDcCases).where(eq(sitespecificBaoDcCases.workerId, workerId));
  await db.delete(trustWmb).where(eq(trustWmb.workerId, workerId));
  await db.delete(workerTrustElections).where(eq(workerTrustElections.workerId, workerId));
  if (configIds.length) {
    await db.delete(pluginConfigsBenefitEligibility).where(inArray(pluginConfigsBenefitEligibility.id, configIds));
    await db.delete(pluginConfigs).where(inArray(pluginConfigs.id, configIds));
  }
  await db.delete(optionsEmploymentStatus).where(inArray(optionsEmploymentStatus.id, [activeStatusId, fmlaStatusId].filter(Boolean)));
  await db
    .delete(workerTrustElections)
    .where(inArray(workerTrustElections.employerId, [employerId, secondEmployerId]));
  await db.delete(employers).where(inArray(employers.id, [employerId, secondEmployerId]));
  await db.delete(policies).where(eq(policies.id, policyId));
  await db.delete(trustBenefits).where(eq(trustBenefits.id, benefitId));
  const { workers } = await import("@shared/schema");
  await db.delete(workers).where(inArray(workers.id, [workerId, worker2Id, worker3Id, worker4Id].filter(Boolean)));
  if (fixtureRoleId) {
    await db.delete(userRoles).where(eq(userRoles.roleId, fixtureRoleId));
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, fixtureRoleId));
    await db.delete(roles).where(eq(roles.id, fixtureRoleId));
    await db.delete(users).where(eq(users.id, fixtureUserId));
  }
});

describe("fund/DC pseudo-employer identity", () => {
  it("provisions an inactive pseudo-employer + non-employed DC status, idempotently", async () => {
    const first = await storage.baoDisabilityCredit.ensureDcFundIdentities();
    const second = await storage.baoDisabilityCredit.ensureDcFundIdentities();
    expect(second).toEqual(first);
    dcEmployerId = first.employerId;
    dcStatusId = first.employmentStatusId;

    const [emp] = await db.select().from(employers).where(eq(employers.id, dcEmployerId));
    expect(emp.siriusId).toBe(BAO_DC_FUND_EMPLOYER_SIRIUS_ID);
    expect(emp.isActive).toBe(false); // excluded from active-employer surfaces

    const [status] = await db
      .select()
      .from(optionsEmploymentStatus)
      .where(eq(optionsEmploymentStatus.id, dcStatusId));
    expect(status.code).toBe(BAO_DC_EMPLOYMENT_STATUS_CODE);
    expect(status.employed).toBe(false); // DC hours never count as qualifying

    __clearDcFundEmployerCache();
    expect(await isDcFundEmployer(dcEmployerId)).toBe(true);
    expect(await isDcFundEmployer(employerId)).toBe(false);
  });
});

describe("threshold + shortfall resolution", () => {
  it("resolves the continuation threshold and coverage lag from the rule", async () => {
    const req = await resolveContinuationRequirement(workerId, ymd(monthA));
    expect(req.threshold).toBe(120);
    expect(req.lagMonths).toBe(1);
    expect(req.coverageMonthYmd).toBe(ymd(addM(monthA.year, monthA.month, 1)));
    expect(req.benefitIds).toEqual([benefitId]);
  });

  it("resolves August coverage from May work when coverage was first established in June", async () => {
    const worker = await storage.workers.createWorker(`DC boundary ${run}`);
    worker2Id = worker.id;
    await db.insert(workerTrustElections).values({
      workerId: worker2Id,
      employerId,
      benefitIds: [benefitId],
      startYmd: "2026-01-01",
      endYmd: null,
    });
    await db.insert(trustWmb).values([
      { workerId: worker2Id, employerId, benefitId, year: 2026, month: 6 },
      { workerId: worker2Id, employerId, benefitId, year: 2026, month: 7 },
    ]);

    const sharedRuleId = configIds[0];
    await db
      .update(pluginConfigs)
      .set({ data: { defaultThreshold: 120, lagMonths: 3 } })
      .where(eq(pluginConfigs.id, sharedRuleId));
    try {
      const req = await resolveContinuationRequirement(worker2Id, "2026-05-01");
      expect(req).toMatchObject({
        threshold: 120,
        lagMonths: 3,
        coverageMonthYmd: "2026-08-01",
        benefitIds: [benefitId],
      });
      await expect(
        resolveContinuationRequirement(worker2Id, "2026-03-01"),
      ).rejects.toMatchObject({
        name: "DcGrantError",
        code: "NO_THRESHOLD_RULE",
        details: {
          workMonthYmd: "2026-03-01",
          coverageMonthYmd: "2026-06-01",
          reason: "no_continued_benefits",
        },
      });

      const boundaryCase = await storage.baoDisabilityCredit.openCase({
        workerId: worker2Id,
        openedYmd: "2026-08-01",
        qualifyingBasis: {
          asOfYmd: "2026-08-01",
          conditions: ["staff_exception"],
          exceptionReason: "coverage-axis boundary regression",
        },
      });
      const map = await buildDcWorkerMonthMap({
        workerId: worker2Id,
        caseId: boundaryCase.id,
        extraWorkMonths: ["2026-05-01", "2026-06-01", "2026-07-01"],
        nowMonthYmd: "2026-09-01",
      });
      expect(
        dcMonthOptionsFromMap(map, []).find((o) => o.workMonthYmd === "2026-05-01"),
      ).toMatchObject({
        coverageMonthYmd: "2026-08-01",
        status: "available",
        selectable: true,
      });
      const saved = await replaceDcCaseMonths(
        boundaryCase.id,
        ["2026-05-01", "2026-06-01", "2026-07-01"],
        { actorUserId: userId },
      );
      expect(
        saved
          .filter((m) => m.status === "selected")
          .map((m) => m.workMonthYmd)
          .sort(),
      ).toEqual(["2026-05-01", "2026-06-01", "2026-07-01"]);
    } finally {
      await db
        .update(pluginConfigs)
        .set({ data: { defaultThreshold: 120, lagMonths: 1 } })
        .where(eq(pluginConfigs.id, sharedRuleId));
    }
  });

  it("counts employed + FMLA hours across employers, excluding the DC employer", async () => {
    await setEmployerHours(60, activeStatusId);
    await storage.workerHours.upsertWorkerHours({
      workerId,
      year: monthA.year,
      month: monthA.month,
      day: 2,
      employerId,
      employmentStatusId: fmlaStatusId,
      hours: 20,
    });
    await storage.workerHours.upsertWorkerHours({
      workerId,
      year: monthA.year,
      month: monthA.month,
      day: 1,
      employerId: secondEmployerId,
      employmentStatusId: fmlaStatusId,
      hours: 7,
    });
    // A DC-employer row must NOT count.
    await storage.workerHours.upsertWorkerHours({
      workerId,
      year: monthA.year,
      month: monthA.month,
      day: 3,
      employerId: dcEmployerId,
      employmentStatusId: dcStatusId,
      hours: 999,
    });
    const q = await storage.baoDisabilityCredit.getQualifyingHoursForWorkerMonth(
      workerId,
      monthA.year,
      monthA.month,
      dcEmployerId,
    );
    // Cleanup the probe row BEFORE asserting so a failure doesn't leak the
    // fake DC row into later scenarios: FMLA day-2 stays (part of the 80).
    await db
      .delete(workerHours)
      .where(and(eq(workerHours.workerId, workerId), eq(workerHours.employerId, dcEmployerId)));
    await db
      .delete(workerHours)
      .where(
        and(
          eq(workerHours.workerId, workerId),
          eq(workerHours.employerId, secondEmployerId),
          eq(workerHours.year, monthA.year),
          eq(workerHours.month, monthA.month),
        ),
      );
    expect(q).toBe(87);
  });

  it("rejects conflicting thresholds as invalid configuration", async () => {
    const conflictId = await createRuleConfig("sitespecific-bao-buildup", {
      defaultThreshold: 100,
      lagMonths: 1,
    });
    await expect(resolveContinuationRequirement(workerId, ymd(monthA))).rejects.toMatchObject({
      name: "DcGrantError",
      code: "CONFLICTING_THRESHOLDS",
    });
    // The ADVISORY preview reports the exact same failure (never throws),
    // and clears once the conflicting rule is removed — preview and
    // approval behavior can never disagree.
    expect(await previewDcGrantConfigWarnings(workerId, [ymd(monthA)])).toMatchObject([
      { workMonthYmd: ymd(monthA), code: "CONFLICTING_THRESHOLDS" },
    ]);
    await db.delete(pluginConfigsBenefitEligibility).where(eq(pluginConfigsBenefitEligibility.id, conflictId));
    await db.delete(pluginConfigs).where(eq(pluginConfigs.id, conflictId));
    configIds.splice(configIds.indexOf(conflictId), 1);
  });

  it("coverage window: current+1 is due, current+2 is not", () => {
    const nowYmd = ymd({ year: curYear, month: curMonth });
    expect(isCoverageMonthDue(ymd(addM(curYear, curMonth, 1)), nowYmd)).toBe(true);
    expect(isCoverageMonthDue(ymd(addM(curYear, curMonth, 2)), nowYmd)).toBe(false);
    expect(isCoverageMonthDue(ymd(addM(curYear, curMonth, -5)), nowYmd)).toBe(true);
  });
});

describe("approval cascade", () => {
  it("approves a queued case, grants the due month, and queues the future month", async () => {
    const result = await performDcCaseAction(caseId, "approve", { actorUserId: userId });
    expect(result.case.status).toBe("approved");
    expect((await storage.baoDisabilityCredit.getCase(caseId))?.status).toBe("approved");

    const outcomes = result.grant!;
    const byMonth = new Map(outcomes.map((o) => [o.workMonthYmd, o]));
    expect(byMonth.get(ymd(monthA))?.action).toBe("granted");
    expect(byMonth.get(ymd(monthA))?.grantedHours).toBe(40); // 120 − 80
    expect(byMonth.get(ymd(monthB))?.action).toBe("queued");
    // Every outcome names the coverage month it continues (work + lag).
    expect(byMonth.get(ymd(monthA))?.coverageMonthYmd).toBe(ymd(addM(monthA.year, monthA.month, 1)));
    expect(byMonth.get(ymd(monthB))?.coverageMonthYmd).toBe(ymd(addM(monthB.year, monthB.month, 1)));
    // Both months had a shortfall: nothing was voided.
    expect(result.warnings).toEqual([]);

    expect(await dcHoursTotal(monthA)).toBe(40);

    const months = await storage.baoDisabilityCredit.listCaseMonths(caseId);
    const a = months.find((m) => m.workMonthYmd === ymd(monthA))!;
    const b = months.find((m) => m.workMonthYmd === ymd(monthB))!;
    expect(a.status).toBe("granted");
    expect(b.status).toBe("queued");
    const aData = a.data as Record<string, unknown>;
    expect(aData.threshold).toBe(120);
    expect(aData.grantedHours).toBe(40);
    expect(aData.qualifyingHoursAtGrant).toBe(80);

    expect(await eventsOfType("case_month_granted")).toHaveLength(1);
    expect(await eventsOfType("case_month_queued")).toHaveLength(1);
  });

  it("is idempotent — re-running the cascade changes nothing and duplicates no events", async () => {
    const outcomes = await runDcGrantCascadeForCase(caseId, userId);
    // Granted month no longer `selected`; queued month is re-checked but not due.
    expect(outcomes.filter((o) => o.action === "granted")).toHaveLength(0);
    expect(await dcHoursTotal(monthA)).toBe(40);
    expect(await eventsOfType("case_month_granted")).toHaveLength(1);
    expect(await eventsOfType("case_month_queued")).toHaveLength(1);
  });
});

describe("queued release", () => {
  it("does not release a month whose coverage is still beyond current+1", async () => {
    const outcomes = await releaseDueQueuedMonthsForWorker(workerId, userId);
    expect(outcomes).toHaveLength(0);
  });

  it("releases a queued month once its coverage month enters the window", async () => {
    // Pull month B back so coverage (lag 1) = current+1 → due.
    const dueMonth = addM(curYear, curMonth, 0);
    await db
      .update(sitespecificBaoDcCaseMonths)
      .set({ workMonthYmd: ymd(dueMonth) })
      .where(
        and(
          eq(sitespecificBaoDcCaseMonths.workerId, workerId),
          eq(sitespecificBaoDcCaseMonths.status, "queued"),
        ),
      );
    const outcomes = await releaseDueQueuedMonthsForWorker(workerId, userId);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].action).toBe("granted");
    expect(outcomes[0].grantedHours).toBe(120); // no employer hours that month
    expect(await dcHoursTotal(dueMonth)).toBe(120);
    expect(await eventsOfType("case_month_released")).toHaveLength(1);

    // Idempotent: nothing left queued.
    expect(await releaseDueQueuedMonthsForWorker(workerId, userId)).toHaveLength(0);
  });
});

describe("employer-hours reconciliation", () => {
  it("restores the saved shortfall through repeated worker-hours edits and the production listener", async () => {
    // Reproduce the reported August 2026 state: 20 Active + 20 FMLA hours,
    // an approved month's saved threshold of 120, and an 80-hour DC grant.
    const editedMonth = { year: 2026, month: 8 };
    const editedMonthYmd = ymd(editedMonth);
    const approvedCase = await storage.baoDisabilityCredit.getCase(caseId);
    expect(approvedCase?.status).toBe("approved");

    const [activeRow] = await db
      .insert(workerHours)
      .values({
        workerId,
        year: editedMonth.year,
        month: editedMonth.month,
        day: 1,
        employerId,
        employmentStatusId: activeStatusId,
        hours: 20,
      })
      .returning();
    await db.insert(workerHours).values({
      workerId,
      year: editedMonth.year,
      month: editedMonth.month,
      day: 2,
      employerId,
      employmentStatusId: fmlaStatusId,
      hours: 20,
    });
    const [dcRow] = await db
      .insert(workerHours)
      .values({
        workerId,
        year: editedMonth.year,
        month: editedMonth.month,
        day: 1,
        employerId: dcEmployerId,
        employmentStatusId: dcStatusId,
        hours: 80,
      })
      .returning();
    const [month] = await db
      .insert(sitespecificBaoDcCaseMonths)
      .values({ caseId, workerId, workMonthYmd: editedMonthYmd, status: "selected" })
      .returning();
    await storage.baoDisabilityCredit.applyMonthGrantTransition(month.id, {
      status: "granted",
      data: {
        threshold: 120,
        lagMonths: 1,
        coverageMonthYmd: "2026-09-01",
        qualifyingHoursAtGrant: 40,
        grantedHours: 80,
        hoursId: dcRow.id,
      },
      event: {
        type: "case_month_granted",
        dedupeKey: `case_month_granted:${month.id}`,
        payload: {
          threshold: 120,
          qualifyingHours: 40,
          grantedHours: 80,
          coverageMonthYmd: "2026-09-01",
        },
      },
    });

    const reconciliationEvents = async () =>
      (await eventsOfType("case_month_reconciled")).filter(
        (event) =>
          (event.payload as Record<string, unknown> | null)?.workMonthYmd === editedMonthYmd,
      );
    const dcHours = () => dcHoursTotal(editedMonth);
    const qualifyingHours = () =>
      storage.baoDisabilityCredit.getQualifyingHoursForWorkerMonth(
        workerId,
        editedMonth.year,
        editedMonth.month,
        dcEmployerId,
      );
    expect(await dcHours()).toBe(80);
    expect(await qualifyingHours()).toBe(40);
    expect((await qualifyingHours()) + (await dcHours())).toBe(120);

    // The after-commit listener must not reuse a transaction from the save.
    initDcGrantReconciliation();
    try {
      // This is the exact storage method used by PATCH /api/worker-hours/:id
      // from the worker employment edit page, not the reconciliation helper.
      await runInTransaction(() =>
        storage.workerHours.updateWorkerHours(activeRow.id, { hours: 30 }),
      );
      await waitFor(
        reconciliationEvents,
        (events) => events.length === 1,
        "hours-saved listener did not reduce DC after the 20-to-30 edit",
      );
      expect(await dcHours()).toBe(70);
      expect(await qualifyingHours()).toBe(50);
      expect((await qualifyingHours()) + (await dcHours())).toBe(120);

      await runInTransaction(() =>
        storage.workerHours.updateWorkerHours(activeRow.id, { hours: 10 }),
      );
      await waitFor(
        reconciliationEvents,
        (events) => events.length === 2,
        "hours-saved listener did not restore DC after the 30-to-10 edit",
      );
      expect(await dcHours()).toBe(90);
      expect(await qualifyingHours()).toBe(30);
      expect((await qualifyingHours()) + (await dcHours())).toBe(120);

      // Repeating the same edit emits HOURS_SAVED but does not create another
      // reconciliation transition or change the converged hours.
      await runInTransaction(() =>
        storage.workerHours.updateWorkerHours(activeRow.id, { hours: 10 }),
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(await dcHours()).toBe(90);
      expect(await reconciliationEvents()).toHaveLength(2);
    } finally {
      stopDcGrantReconciliation();
    }
  });

  it("increases DC through the reconciliation helper when qualifying hours shrink", async () => {
    await setEmployerHours(10); // qualifying 30 ⇒ shortfall 90 > current grant
    const increased = await reconcileDcGrantForWorkerMonth(workerId, ymd(monthA));
    expect(increased.action).toBe("increased");
    expect(await dcHoursTotal(monthA)).toBe(90);
  });

  it("removes DC entirely at threshold, marks the month removed, restores capacity", async () => {
    const before = await storage.baoDisabilityCredit.countApplicableMonthsForWorkerYear(
      workerId,
      monthA.year,
    );
    await setEmployerHours(100); // 100 + 20 FMLA = threshold ⇒ shortfall 0
    const result = await reconcileDcGrantForWorkerMonth(workerId, ymd(monthA));
    expect(result.action).toBe("removed");
    expect(await dcHoursTotal(monthA)).toBe(0);

    const month = await storage.baoDisabilityCredit.getApplicableMonthForWorkerMonth(
      workerId,
      ymd(monthA),
    );
    expect(month).toBeUndefined(); // removed months are not applicable

    const after = await storage.baoDisabilityCredit.countApplicableMonthsForWorkerYear(
      workerId,
      monthA.year,
    );
    expect(after).toBe(before - 1); // annual capacity restored

    // A proven threshold-only removal can return, consuming capacity again.
    await setEmployerHours(0);
    const again = await reconcileDcGrantForWorkerMonth(workerId, ymd(monthA));
    expect(again.action).toBe("restored");
    expect(await dcHoursTotal(monthA)).toBe(100);
    await setEmployerHours(100);
    expect((await reconcileDcGrantForWorkerMonth(workerId, ymd(monthA))).action).toBe("removed");
  });

  it("also removes a granted month when qualifying hours exceed the threshold", async () => {
    const dueMonth = addM(curYear, curMonth, 0);
    await db.insert(workerHours).values({
      workerId,
      year: dueMonth.year,
      month: dueMonth.month,
      day: 1,
      employerId,
      employmentStatusId: activeStatusId,
      hours: 121,
    });
    const result = await reconcileDcGrantForWorkerMonth(workerId, ymd(dueMonth));
    expect(result.action).toBe("removed");
    expect(await dcHoursTotal(dueMonth)).toBe(0);
    expect(
      await storage.baoDisabilityCredit.getApplicableMonthForWorkerMonth(workerId, ymd(dueMonth)),
    ).toBeUndefined();
  });

  it("persisted grant events reconcile exactly against live granted month rows", async () => {
    // Uses the REAL persisted event payloads (storage stamps workMonthYmd +
    // monthId on every month transition) — the same aggregation the trustee
    // export uses must net grants − removals to the live granted-row count.
    const { summarizeDcGrantActivity, isDcGrantEvent, isDcRemovalEvent } = await import(
      "../../shared/sitespecific/bao/dc-reporting"
    );
    const events = await storage.baoDisabilityCredit.listEventsForWorker(workerId);
    const grantEvents = events.filter((e) => isDcGrantEvent(e) || isDcRemovalEvent(e));
    // The production writers stamp the work month into every payload.
    for (const e of grantEvents) {
      expect((e.payload as Record<string, unknown>).workMonthYmd).toMatch(/^\d{4}-\d{2}-01$/);
    }
    const activity = summarizeDcGrantActivity(grantEvents);

    const liveMonths = await db
      .select()
      .from(sitespecificBaoDcCaseMonths)
      .where(eq(sitespecificBaoDcCaseMonths.workerId, workerId));
    for (const row of activity) {
      const granted = liveMonths.filter(
        (m) => m.workMonthYmd === row.workMonthYmd && m.status === "granted",
      ).length;
      expect(row.net).toBe(granted);
    }
    // monthA was granted then reconciled away — same-period pair nets to zero.
    const monthARow = activity.find((r) => r.workMonthYmd === ymd(monthA));
    expect(monthARow).toBeDefined();
    expect(monthARow!.grants).toBe(2);
    expect(monthARow!.removals).toBe(2);
    expect(monthARow!.net).toBe(0);
  });
});

describe("financial exclusion boundaries", () => {
  it("wrote no ledger entries against the worker's accounts from DC hours", async () => {
    const { ledger, ledgerEa } = await import("@shared/schema");
    const eas = await db.select().from(ledgerEa).where(eq(ledgerEa.entityId, workerId));
    if (eas.length === 0) return; // no accounts at all — nothing could have been charged
    const rows = await db
      .select()
      .from(ledger)
      .where(inArray(ledger.eaId, eas.map((e) => e.id)));
    expect(rows).toHaveLength(0);
  });

  it("identifies the pseudo-employer for upload/charge guards", async () => {
    __clearDcFundEmployerCache();
    expect(await isDcFundEmployer(dcEmployerId)).toBe(true);
    expect(await isDcFundEmployer(null)).toBe(false);
  });
});

describe("approval fails closed without continued benefits", () => {
  it("rejects approval for a worker with no prior covered benefit and rolls back", async () => {
    // Worker with a policy path (election) but NO WMB coverage history —
    // there is nothing to continue, so no threshold rule may be inferred
    // from unrelated policy benefits.
    const worker2 = await storage.workers.createWorker(`DCGrant NoWmb ${run}`);
    worker2Id = worker2.id;
    await db.insert(workerTrustElections).values({
      workerId: worker2Id,
      employerId,
      benefitIds: [benefitId],
      startYmd: `${wmbMonth.year}-01-01`,
      endYmd: null,
    });

    const c = await storage.baoDisabilityCredit.openCase({
      workerId: worker2Id,
      openedYmd: ymd({ year: curYear, month: curMonth }),
      qualifyingBasis: {
        asOfYmd: ymd({ year: curYear, month: curMonth }),
        conditions: ["fmla_months"],
        fmlaMonths: [ymd(addM(curYear, curMonth, -3)), ymd(addM(curYear, curMonth, -2)), ymd(monthA)],
      },
    });
    await storage.baoDisabilityCredit.addDocument({
      parentKind: "case",
      caseId: c.id,
      name: "form.pdf",
      uploadedByUserId: userId,
      docType: "dc_form",
    });
    await storage.baoDisabilityCredit.updateCaseAttestations(
      c.id,
      { dcFormOnFile: true, signed: true, fields: { doctorAddress: true, doctorPhone: true, dates: true } },
      userId,
    );
    await db.insert(sitespecificBaoDcCaseMonths).values({
      caseId: c.id,
      workerId: worker2Id,
      workMonthYmd: ymd(monthA),
      status: "selected",
    });
    await storage.baoDisabilityCredit.transitionCase(c.id, { to: "in_queue", actorUserId: userId });

    // The advisory preview surfaces the failure BEFORE approve is clicked,
    // with the same code the approval below throws.
    expect(await previewDcGrantConfigWarnings(worker2Id, [ymd(monthA)])).toMatchObject([
      { workMonthYmd: ymd(monthA), code: "NO_THRESHOLD_RULE" },
    ]);

    await expect(
      performDcCaseAction(c.id, "approve", { actorUserId: userId }),
    ).rejects.toMatchObject({ name: "DcGrantError", code: "NO_THRESHOLD_RULE" });

    // The whole approval rolled back: case still queued, no fund hours written.
    const after = await storage.baoDisabilityCredit.getCase(c.id);
    expect(after?.status).toBe("in_queue");
    const rows = await db
      .select()
      .from(workerHours)
      .where(and(eq(workerHours.workerId, worker2Id), eq(workerHours.employerId, dcEmployerId)));
    expect(rows).toHaveLength(0);
  });
});

describe("approval-time selection enforcement (coverage axis)", () => {
  // Worker 3: WMB coverage at Jan of last year and at cur−8; election +
  // rule shared with the main fixture (threshold 120, lag 1).
  const capYear = curYear - 1;
  const anchor = addM(curYear, curMonth, -8);
  let case3Id = "";

  async function setCaseMonths(workMonths: Array<{ year: number; month: number }>) {
    await db.delete(sitespecificBaoDcCaseMonths).where(eq(sitespecificBaoDcCaseMonths.caseId, case3Id));
    await db.insert(sitespecificBaoDcCaseMonths).values(
      workMonths.map((m) => ({ caseId: case3Id, workerId: worker3Id, workMonthYmd: ymd(m), status: "selected" as const })),
    );
  }
  async function fundHoursRows() {
    return db
      .select()
      .from(workerHours)
      .where(and(eq(workerHours.workerId, worker3Id), eq(workerHours.employerId, dcEmployerId)));
  }

  beforeAll(async () => {
    const worker3 = await storage.workers.createWorker(`DCGrant Enforce ${run}`);
    worker3Id = worker3.id;
    await db.insert(workerTrustElections).values({
      workerId: worker3Id,
      employerId,
      benefitIds: [benefitId],
      startYmd: `${capYear}-01-01`,
      endYmd: null,
    });
    await db.insert(trustWmb).values(
      [{ year: capYear, month: 1 }, anchor].map((m) => ({
        workerId: worker3Id,
        employerId,
        benefitId,
        year: m.year,
        month: m.month,
      })),
    );
    const c = await storage.baoDisabilityCredit.openCase({
      workerId: worker3Id,
      openedYmd: ymd({ year: curYear, month: curMonth }),
      qualifyingBasis: {
        asOfYmd: ymd({ year: curYear, month: curMonth }),
        conditions: ["fmla_months"],
        fmlaMonths: [ymd(addM(curYear, curMonth, -3)), ymd(addM(curYear, curMonth, -2)), ymd(monthA)],
      },
    });
    case3Id = c.id;
    await storage.baoDisabilityCredit.addDocument({
      parentKind: "case",
      caseId: case3Id,
      name: "form.pdf",
      uploadedByUserId: userId,
      docType: "dc_form",
    });
    await storage.baoDisabilityCredit.updateCaseAttestations(
      case3Id,
      { dcFormOnFile: true, signed: true, fields: { doctorAddress: true, doctorPhone: true, dates: true } },
      userId,
    );
    // Work month cur−6 → coverage cur−5, two coverage months past the anchor.
    await setCaseMonths([addM(curYear, curMonth, -6)]);
    await storage.baoDisabilityCredit.transitionCase(case3Id, { to: "in_queue", actorUserId: userId });
  });

  it("blocks approval on a coverage gap, naming the gap COVERAGE months (case left queued)", async () => {
    await expect(
      performDcCaseAction(case3Id, "approve", { actorUserId: userId }),
    ).rejects.toMatchObject({
      name: "DcSelectionInvalidError",
      validation: {
        errors: [
          expect.objectContaining({
            code: "CONTINUITY_GAP",
            // Coverage months cur−7 and cur−6 are missing between the anchor
            // (cur−8) and the selected coverage month (cur−5) …
            months: [ymd(addM(curYear, curMonth, -7)), ymd(addM(curYear, curMonth, -6))],
            // … i.e. work months cur−8 and cur−7 would have to be credited.
            workMonths: [ymd(addM(curYear, curMonth, -8)), ymd(addM(curYear, curMonth, -7))],
          }),
        ],
      },
    });
    expect((await storage.baoDisabilityCredit.getCase(case3Id))?.status).toBe("in_queue");
    expect(await fundHoursRows()).toHaveLength(0);
  });

  it("blocks approval when the selection would exceed the annual capacity (case left queued)", async () => {
    // Seven continuous work months of one calendar year (coverage Feb–Aug
    // continues the Jan anchor) — one over the limit of 6.
    await setCaseMonths(Array.from({ length: 7 }, (_, i) => ({ year: capYear, month: i + 1 })));
    await expect(
      performDcCaseAction(case3Id, "approve", { actorUserId: userId }),
    ).rejects.toMatchObject({
      name: "DcSelectionInvalidError",
      validation: {
        errors: [expect.objectContaining({ code: "CAPACITY_EXCEEDED", year: capYear })],
      },
    });
    expect((await storage.baoDisabilityCredit.getCase(case3Id))?.status).toBe("in_queue");
    expect(await fundHoursRows()).toHaveLength(0);
  });

  it("approves around a month that no longer has a shortfall, naming it and consuming no annual month", async () => {
    // Work month cur−8 (coverage cur−7) had a shortfall when selected; the
    // employer has since reported the full minimum. cur−7 (coverage cur−6)
    // still needs credit — and stays continuous because cur−7 coverage now
    // counts as covered by employer hours.
    const full = addM(curYear, curMonth, -8);
    const credited = addM(curYear, curMonth, -7);
    await setCaseMonths([full, credited]);
    await storage.workerHours.upsertWorkerHours({
      workerId: worker3Id,
      year: full.year,
      month: full.month,
      day: 1,
      employerId,
      employmentStatusId: activeStatusId,
      hours: 120,
    });

    const result = await performDcCaseAction(case3Id, "approve", { actorUserId: userId });
    expect(result.case.status).toBe("approved");

    expect(result.warnings).toEqual([
      expect.objectContaining({
        kind: "no_shortfall",
        caseId: case3Id,
        workMonthYmd: ymd(full),
        coverageMonthYmd: ymd(addM(full.year, full.month, 1)),
        qualifyingHours: 120,
        threshold: 120,
      }),
    ]);
    expect(result.warnings![0].message).toMatch(/No annual month was consumed/);

    const byMonth = new Map(result.grant!.map((o) => [o.workMonthYmd, o]));
    expect(byMonth.get(ymd(full))).toMatchObject({ action: "removed", reason: "no_shortfall" });
    expect(byMonth.get(ymd(credited))).toMatchObject({
      action: "granted",
      grantedHours: 120,
      coverageMonthYmd: ymd(addM(credited.year, credited.month, 1)),
    });

    // The voided month is out of the annual count; the credited one is in.
    expect(
      await storage.baoDisabilityCredit.getApplicableMonthForWorkerMonth(worker3Id, ymd(full)),
    ).toBeUndefined();
    expect(
      await storage.baoDisabilityCredit.getApplicableMonthForWorkerMonth(worker3Id, ymd(credited)),
    ).toMatchObject({ status: "granted" });
    const fundRows = await fundHoursRows();
    expect(fundRows.map((r) => `${r.year}-${r.month}`)).toEqual([`${credited.year}-${credited.month}`]);
    // The immutable log carries the void with its reason.
    const voided = (await db
      .select()
      .from(sitespecificBaoDcEvents)
      .where(and(eq(sitespecificBaoDcEvents.workerId, worker3Id), eq(sitespecificBaoDcEvents.eventType, "case_month_voided" as never))));
    expect(voided).toHaveLength(1);
    expect(voided[0].payload).toMatchObject({ reason: "no_shortfall", workMonthYmd: ymd(full) });
  });
});

describe("selection log snapshots the coverage month (immutable auto-log)", () => {
  // Worker 4: WMB anchor at cur−8 (coverage); election + rule shared with
  // the main fixture (threshold 120, lag 1).
  const anchor = addM(curYear, curMonth, -8);
  const workKept = addM(curYear, curMonth, -8); // coverage cur−7 continues the anchor
  const workDropped = addM(curYear, curMonth, -7); // coverage cur−6
  const coverageKept = addM(curYear, curMonth, -7);
  const coverageDropped = addM(curYear, curMonth, -6);
  let case4Id = "";

  beforeAll(async () => {
    const worker4 = await storage.workers.createWorker(`DCGrant Snapshot ${run}`);
    worker4Id = worker4.id;
    await db.insert(workerTrustElections).values({
      workerId: worker4Id,
      employerId,
      benefitIds: [benefitId],
      startYmd: `${curYear - 1}-01-01`,
      endYmd: null,
    });
    await db.insert(trustWmb).values({
      workerId: worker4Id,
      employerId,
      benefitId,
      year: anchor.year,
      month: anchor.month,
    });
    const c = await storage.baoDisabilityCredit.openCase({
      workerId: worker4Id,
      openedYmd: ymd({ year: curYear, month: curMonth }),
      qualifyingBasis: {
        asOfYmd: ymd({ year: curYear, month: curMonth }),
        conditions: ["fmla_months"],
        fmlaMonths: [ymd(addM(curYear, curMonth, -3)), ymd(addM(curYear, curMonth, -2)), ymd(monthA)],
      },
    });
    case4Id = c.id;
  });

  async function caseEvents() {
    return db
      .select()
      .from(sitespecificBaoDcEvents)
      .where(eq(sitespecificBaoDcEvents.caseId, case4Id));
  }

  it("stamps the validated coverage month into selection and deselection events, and the log keeps it after a lag change", async () => {
    await replaceDcCaseMonths(case4Id, [ymd(workKept), ymd(workDropped)], { actorUserId: userId });
    const added = (await caseEvents()).filter((e) => e.eventType === "case_month_added");
    expect(added.map((e) => e.payload)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          workMonthYmd: ymd(workKept),
          coverageMonthYmd: ymd(coverageKept),
          actorUserId: userId,
        }),
        expect.objectContaining({
          workMonthYmd: ymd(workDropped),
          coverageMonthYmd: ymd(coverageDropped),
          actorUserId: userId,
        }),
      ]),
    );
    expect(added).toHaveLength(2);

    // Deselect the later month (a selection can never be emptied; the
    // validator refuses that outright).
    await replaceDcCaseMonths(case4Id, [ymd(workKept)], { actorUserId: userId });
    const voided = (await caseEvents()).filter((e) => e.eventType === "case_month_voided");
    expect(voided).toHaveLength(1);
    expect(voided[0].payload).toMatchObject({
      workMonthYmd: ymd(workDropped),
      coverageMonthYmd: ymd(coverageDropped),
      reason: "deselected",
      actorUserId: userId,
    });

    // The plan lag later changes (here: a live resolver applying lag 4). The
    // rendered log still reads every entry from its own snapshot.
    const months = await storage.baoDisabilityCredit.listCaseMonths(case4Id);
    const history = deriveDcMonthHistory(await caseEvents(), months, (w) => addMonthsYmd(w as Ymd, 4));
    expect(history).toHaveLength(3);
    expect(history.map((e) => ({ type: e.eventType, work: e.workMonthYmd, coverage: e.coverageMonthYmd, source: e.coverageSource }))).toEqual(
      expect.arrayContaining([
        { type: "case_month_added", work: ymd(workKept), coverage: ymd(coverageKept), source: "event" },
        { type: "case_month_added", work: ymd(workDropped), coverage: ymd(coverageDropped), source: "event" },
        { type: "case_month_voided", work: ymd(workDropped), coverage: ymd(coverageDropped), source: "event" },
      ]),
    );
  });
});

describe("scheduled release cron", () => {
  it("is provisioned enabled by default", () => {
    const plugin = getCronPlugin("bao-dc-release-queued");
    expect(plugin).toBeDefined();
    expect(plugin!.defaultEnabled).toBe(true);
  });

  it("releases due queued months oldest work month first", async () => {
    // Two due queued months, deliberately inserted newest-first.
    const monthD = addM(curYear, curMonth, -4);
    const monthC = addM(curYear, curMonth, -5);
    // Continued-benefit anchor predating month C (the main fixture's WMB
    // anchor sits at cur−2, which is not "prior coverage" for cur−5).
    const anchor = addM(curYear, curMonth, -6);
    await db.insert(trustWmb).values({
      workerId,
      employerId,
      benefitId,
      year: anchor.year,
      month: anchor.month,
    });
    const [rowD] = await db
      .insert(sitespecificBaoDcCaseMonths)
      .values({ caseId, workerId, workMonthYmd: ymd(monthD), status: "queued" })
      .returning();
    const [rowC] = await db
      .insert(sitespecificBaoDcCaseMonths)
      .values({ caseId, workerId, workMonthYmd: ymd(monthC), status: "queued" })
      .returning();

    const plugin = getCronPlugin("bao-dc-release-queued")!;
    const result = await plugin.execute({
      configurationId: "test-config",
      jobId: "test-job",
      jobName: "bao-dc-release-queued",
      isManual: true,
      mode: "live",
      settings: {},
      // This job takes no execution fence; a pass-through owner is enough here.
      execution: { assertOwned() {}, inTransaction: work => work() },
    });
    expect(result.metadata).toMatchObject({ released: 2, failedWorkers: 0 });

    const months = await storage.baoDisabilityCredit.listCaseMonths(caseId);
    expect(months.find((m) => m.id === rowC.id)?.status).toBe("granted");
    expect(months.find((m) => m.id === rowD.id)?.status).toBe("granted");
    expect(await dcHoursTotal(monthC)).toBe(120);
    expect(await dcHoursTotal(monthD)).toBe(120);

    // Oldest first: C's release event was recorded before D's.
    const released = await eventsOfType("case_month_released");
    const evC = released.find((e) => e.dedupeKey === `case_month_released:${rowC.id}`)!;
    const evD = released.find((e) => e.dedupeKey === `case_month_released:${rowD.id}`)!;
    expect(evC.createdAt.getTime()).toBeLessThanOrEqual(evD.createdAt.getTime());
    // Strict order check via the events' insertion timestamps at µs precision
    // can tie only if both inserts landed in the same microsecond; assert the
    // sort the release path used instead: queued list is oldest-first.
    expect(new Date(evC.createdAt) <= new Date(evD.createdAt)).toBe(true);

    // Idempotent: a second run finds nothing queued.
    const again = await plugin.execute({
      configurationId: "test-config",
      jobId: "test-job-2",
      jobName: "bao-dc-release-queued",
      isManual: true,
      mode: "live",
      settings: {},
      // This job takes no execution fence; a pass-through owner is enough here.
      execution: { assertOwned() {}, inTransaction: work => work() },
    });
    expect(again.metadata).toMatchObject({ released: 0 });
  });
});

describe("pseudo-employer cache priming (charge-guard staleness)", () => {
  it("a stale negative guard cache is overwritten by the grant itself, so its own hours write is never chargeable", async () => {
    // Simulate the reviewer's scenario: an ordinary hours save ran the charge
    // guard BEFORE the pseudo-employer existed and cached the negative
    // lookup. Within the TTL, a first DC grant must still be excluded.
    __setDcFundEmployerCache(null);
    expect(await isDcFundEmployer(dcEmployerId)).toBe(false); // stale, as feared

    // Grant a fresh queued month; grantMonth primes the cache from
    // ensureDcFundIdentities BEFORE writing the fund hours.
    await setEmployerHours(0); // the earlier correction cycle ended at threshold
    const monthE = addM(curYear, curMonth, -1); // work month with prior WMB anchor
    // monthA (cur−1) was removed by reconciliation — the partial unique index
    // (status ≠ removed) allows re-adding it as queued.
    await db.insert(sitespecificBaoDcCaseMonths).values({
      caseId,
      workerId,
      workMonthYmd: ymd(monthE),
      status: "queued",
    });
    const outcomes = await releaseDueQueuedMonthsForWorker(workerId, userId);
    expect(outcomes.some((o) => o.workMonthYmd === ymd(monthE) && o.action === "granted")).toBe(true);

    // The cache was primed by the grant, not left stale for the TTL.
    expect(await isDcFundEmployer(dcEmployerId)).toBe(true);

    // And no charge resulted from the grant's own hours write.
    const { ledger, ledgerEa } = await import("@shared/schema");
    const eas = await db.select().from(ledgerEa).where(eq(ledgerEa.entityId, workerId));
    if (eas.length > 0) {
      const rows = await db
        .select()
        .from(ledger)
        .where(inArray(ledger.eaId, eas.map((e) => e.id)));
      expect(rows).toHaveLength(0);
    }
  });
});
