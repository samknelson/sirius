import type { TrustWmbScanQueue } from "@shared/schema";
import type { CoveredDependent, DependentCoverageEvidence } from "@shared/covered-dependent-history";
import { IMPORTED_COVERAGE_NOTE, type CoverageDecisionSource } from "../../../../../trust.benefits/shared/monthly-coverage-decision";
import { resolveImportedHistory } from "./imported-coverage-authority";
import type { SubscriberDependentHistoryRow } from "../../../../../trust.benefits/server/storage/trust/wmb";
import { storage } from "../../../../../../server/storage/database";
import {
  createPolicyResolutionCache,
  resolveEmployerPolicyAsOf,
} from "../../../../../../server/services/policy-resolution";
import { getSystemTimeZone } from "../../../../../../server/config/system-timezone";
import { getZonedDateParts } from "../../../../../trust.benefits.scan/server/services/benefit-scan-schedule";
import {
  fromOrdinal,
  lastDayOfMonthYmd,
  resolveBaoThreshold,
  toOrdinal,
  type BaoThresholdReads,
} from "../../../plugins/trust/eligibility/plugins/bao-shared";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DEFAULT_THRESHOLD = 100;
const HISTORY_PAGE_LIMIT = 120;

export interface WorkerMonthlyCoverageHistoryMonth {
  coverageMonth: { year: number; month: number; label: string };
  workMonth: { year: number; month: number; label: string };
  employerHours: Array<{ employerId: string | null; employerName: string; reported: number | null }> | null;
  hours: { reported: number | null; required: number | null } | null;
  status: "active" | "inactive" | "unknown";
  decisionSource?: CoverageDecisionSource;
  decisionExplanation?: string;
  reasons: string[];
  medical: string[];
  dental: string[];
  other: string[];
  medicalBenefitIcons: BenefitIcon[];
  dentalBenefitIcons: BenefitIcon[];
  otherBenefitIcons: Array<{ name: string; icon: string | null; color: string | null }>;
  charge: string | null;
  dependentCoverage: DependentCoverageEvidence;
}

type BenefitIcon = { name: string; icon: string | null; color: string | null };

export interface WorkerMonthlyCoverageHistory {
  months: WorkerMonthlyCoverageHistoryMonth[];
  total: number;
  showCharges: boolean;
  partial: boolean;
  dependentHistoryAvailable: boolean;
}

type BenefitPresence = Awaited<ReturnType<typeof storage.trust.wmb.getWorkerBenefitPresence>>[number];
type MonthlyHours = Awaited<ReturnType<typeof storage.workerHours.getWorkerHoursMonthly>>[number];
type MonthlyCharge = {
  accountId: string;
  ym: string;
  balanceDelta: string;
  chargeTotal: string;
  hadNonzeroBalance?: boolean;
};
type MonthlyEmployerHours = {
  employerId: string | null;
  employerName: string;
  reported: number | null;
};
type MonthlyHoursEvidence = {
  employers: MonthlyEmployerHours[];
  reported: number | null;
};

export function coverageMonthLabel(year: number, month: number) {
  return `${MONTHS[month - 1]} ${year}`;
}

export function groupDependentCoverage(rows: SubscriberDependentHistoryRow[]): CoveredDependent[] {
  const people = new Map<string, CoveredDependent>();
  for (const row of rows) {
    let person = people.get(row.personId);
    if (!person) {
      person = {
        personId: row.personId,
        name: row.name?.trim() || `Unknown covered person (${row.personId})`,
        relationship: row.relationship?.trim() || null,
        benefits: [],
      };
      people.set(row.personId, person);
    } else if (person.relationship !== (row.relationship?.trim() || null)) {
      person.relationship = null;
    }
    if (!person.benefits.some((benefit) => benefit.id === row.benefitId)) {
      person.benefits.push({
        id: row.benefitId,
        name: row.benefitName?.trim() || `Unknown benefit (${row.benefitId})`,
        icon: row.benefitIcon,
        color: row.benefitColor,
      });
    }
  }
  return [...people.values()].map((person) => ({
    ...person, benefits: person.benefits.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  })).sort((a, b) => a.name.localeCompare(b.name) || a.personId.localeCompare(b.personId));
}

function parseMoneyCents(value: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error(`Invalid ledger amount: ${value}`);
  const cents = BigInt(match[2]) * 100n + BigInt((match[3] ?? "").padEnd(2, "0") || "0");
  return match[1] ? -cents : cents;
}

function formatMoneyCents(cents: bigint): string {
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

export function deriveChargeHistory(rows: MonthlyCharge[]) {
  const balanceByAccount = new Map<string, bigint>();
  let hadNonzeroHistoricalBalance = rows.some((row) => row.hadNonzeroBalance === true);
  const chargeByMonth = new Map<string, bigint>();
  const chronological = [...rows].sort((a, b) =>
    a.ym.localeCompare(b.ym) || a.accountId.localeCompare(b.accountId),
  );
  for (const row of chronological) {
    const balance = (balanceByAccount.get(row.accountId) ?? 0n) + parseMoneyCents(row.balanceDelta);
    balanceByAccount.set(row.accountId, balance);
    if (balance !== 0n) hadNonzeroHistoricalBalance = true;
    chargeByMonth.set(
      row.ym,
      (chargeByMonth.get(row.ym) ?? 0n) + parseMoneyCents(row.chargeTotal),
    );
  }
  return {
    showCharges: hadNonzeroHistoricalBalance,
    charges: new Map(Array.from(chargeByMonth, ([ym, cents]) => [ym, formatMoneyCents(cents)])),
  };
}

export function classifyBenefitPresence(rows: BenefitPresence[]) {
  const result = {
    medical: new Map<string, BenefitIcon>(),
    dental: new Map<string, BenefitIcon>(),
    other: new Map<string, BenefitIcon>(),
  };
  for (const row of rows) {
    const name = row.benefitName?.trim();
    if (!name) continue;
    const category = `${row.benefitTypeName ?? ""} ${name}`.toLowerCase();
    const group = /\bmedical\b/.test(category)
      ? result.medical
      : /\bdental\b/.test(category)
        ? result.dental
        : result.other;
    if (!group.has(name)) {
      group.set(name, {
        name,
        icon: row.benefitTypeIcon ?? null,
        color: row.benefitColor ?? row.benefitTypeColor ?? null,
      });
    }
  }
  const sortedIcons = (group: Map<string, BenefitIcon>) =>
    [...group.values()].sort((a, b) => a.name.localeCompare(b.name));
  const medicalBenefitIcons = sortedIcons(result.medical);
  const dentalBenefitIcons = sortedIcons(result.dental);
  const otherBenefitIcons = sortedIcons(result.other);
  return {
    medical: medicalBenefitIcons.map(({ name }) => name),
    dental: dentalBenefitIcons.map(({ name }) => name),
    other: otherBenefitIcons.map(({ name }) => name),
    medicalBenefitIcons,
    dentalBenefitIcons,
    otherBenefitIcons,
  };
}

/** Combines monthly rows (which can be split by employment status) by employer. */
export function aggregateEmployerHours(rows: MonthlyHours[]): MonthlyHoursEvidence {
  const byEmployer = new Map<string, {
    employerId: string | null;
    employerName: string;
    reported: number;
    hasReportedHours: boolean;
    hasUnavailableHours: boolean;
  }>();
  for (const row of rows) {
    const employerId = row.employerId ?? null;
    const employerName = typeof row.employer?.name === "string" && row.employer.name.trim()
      ? row.employer.name.trim()
      : employerId
        ? `Unknown employer (${employerId})`
        : "Unknown employer";
    const key = employerId ?? `unknown:${employerName}`;
    let entry = byEmployer.get(key);
    if (!entry) {
      entry = {
        employerId,
        employerName,
        reported: 0,
        hasReportedHours: false,
        hasUnavailableHours: false,
      };
      byEmployer.set(key, entry);
    }
    if (row.totalHours === null || row.totalHours === undefined || row.totalHours === "") {
      entry.hasUnavailableHours = true;
      continue;
    }
    const reported = Number(row.totalHours);
    if (!Number.isFinite(reported)) {
      entry.hasUnavailableHours = true;
      continue;
    }
    entry.reported += reported;
    entry.hasReportedHours = true;
  }

  const employers = Array.from(byEmployer.values(), (entry) => ({
    employerId: entry.employerId,
    employerName: entry.employerName,
    reported: entry.hasUnavailableHours
      ? null
      : roundHours(entry.hasReportedHours ? entry.reported : 0),
  })).sort((a, b) =>
    a.employerName.localeCompare(b.employerName) ||
    (a.employerId ?? "").localeCompare(b.employerId ?? ""),
  );
  const reported = employers.every((employer) => employer.reported !== null)
    ? roundHours(employers.reduce((sum, employer) => sum + (employer.reported ?? 0), 0))
    : null;
  return { employers, reported };
}

function roundHours(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

type ScanDecision = { status: "active" | "inactive" | "unknown"; reasons: string[] };

/** Missing or stale scan results never become negative coverage evidence. */
export function scanDecisionForMonth(
  rows: TrustWmbScanQueue[],
  coverageRows: BenefitPresence[],
  year: number,
  month: number,
): ScanDecision {
  const hasRecordedCoverage = coverageRows.some((row) => row.year === year && row.month === month);
  if (hasRecordedCoverage) return { status: "active", reasons: [] };

  const latest = rows.filter((row) => row.year === year && row.month === month)
    .sort((a, b) =>
      (new Date((b as typeof b & { queuedAt?: Date }).queuedAt ?? b.completedAt ?? 0).getTime() -
       new Date((a as typeof a & { queuedAt?: Date }).queuedAt ?? a.completedAt ?? 0).getTime()) ||
      b.id.localeCompare(a.id),
    )[0];
  if (latest?.status === "pending" || latest?.status === "processing") {
    return { status: "unknown", reasons: ["A coverage scan is still in progress."] };
  }
  if (latest && latest.status !== "success") {
    return { status: "unknown", reasons: ["The coverage scan did not complete successfully. A reliable decision is unavailable."] };
  }
  const completed = latest;
  if (
    !completed ||
    completed.status !== "success" ||
    !completed.completedAt ||
    completed.resultSummary === null ||
    completed.resultSummary === undefined
  ) {
    return { status: "unknown", reasons: ["No reliable completed coverage decision is available."] };
  }
  const failedCauses = failedBaoCauses(completed.resultSummary);
  if (!Array.isArray((completed.resultSummary as { actions?: unknown } | null)?.actions)) {
    return { status: "unknown", reasons: ["The completed coverage scan result is unreadable."] };
  }
  return {
    status: "inactive",
    reasons: failedCauses.length ? failedCauses : ["No failed BAO eligibility rule was recorded for this month."],
  };
}

function failedBaoCauses(summary: unknown): string[] {
  const actions = (summary as { actions?: unknown[] } | null)?.actions;
  if (!Array.isArray(actions)) return [];
  const failed = new Set<string>();
  for (const action of actions as any[]) {
    if (action?.eligible !== false || !["none", "delete"].includes(action?.action)) continue;
    const results = Array.isArray(action.pluginResults) ? action.pluginResults : [];
    for (const result of results) {
      if (result?.eligible !== false) continue;
      switch (result.pluginKey) {
        case "sitespecific-bao-buildup":
          failed.add("Buildup Incomplete");
          break;
        case "sitespecific-bao-threshold":
          failed.add("Low Hours");
          break;
        case "sitespecific-bao-ee-contributions":
          failed.add("Unpaid Employee Contributions");
          break;
        case "election":
          failed.add("No Election");
          break;
      }
    }
  }
  return [
    "Buildup Incomplete",
    "Low Hours",
    "Unpaid Employee Contributions",
    "No Election",
  ].filter((reason) => failed.has(reason));
}

function monthOrdinalFromYmd(ymd: string): number {
  const [year, month] = ymd.slice(0, 7).split("-").map(Number);
  return toOrdinal(year, month);
}

function ymd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

async function getPolicyThresholdDefaults(workerId: string, coverageOrdinals: number[], monthlyHours: MonthlyHours[]) {
  const elections = await storage.workerTrustElections.listByWorker(workerId);
  const cache = createPolicyResolutionCache();
  const resolvedByMonth = new Map<number, { employerId: string | null; policyId: string | null }>();
  const policies = new Map<string, Promise<any>>();
  for (const ordinal of coverageOrdinals) {
    const { year, month } = fromOrdinal(ordinal);
    const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const asOf = ymd(year, month, endDay);
    const activeEmployerIds = Array.from(new Set(
      elections
        .filter((election) => election.startYmd <= asOf && (!election.endYmd || election.endYmd >= asOf))
        .flatMap((election) => election.employerId ? [election.employerId] : []),
    ));
    const source = fromOrdinal(ordinal - 3);
    const sourceRows = monthlyHours.filter((row) =>
      Number(row.year) === source.year && Number(row.month) === source.month && row.employerId);
    const homeIds = Array.from(new Set(sourceRows
      .filter((row) => row.homeStatus === "all" || row.homeStatus === "some")
      .map((row) => row.employerId as string)));
    const historicalIds = homeIds.length ? homeIds : Array.from(new Set(sourceRows.map((row) => row.employerId as string)));
    const employerIds = activeEmployerIds.length ? activeEmployerIds : historicalIds;
    const policyResults = await Promise.all(employerIds.map((employerId) => {
      const key = `${employerId}:${asOf}`;
      let result = policies.get(key);
      if (!result) {
        result = resolveEmployerPolicyAsOf(storage, employerId, asOf, cache);
        policies.set(key, result);
      }
      return result;
    }));
    const policyIds = new Set(policyResults.map((result) => result.policy?.id).filter(Boolean));
    resolvedByMonth.set(ordinal, {
      employerId: employerIds.length === 1 ? employerIds[0] : null,
      policyId: policyIds.size === 1 && policyResults.every((result) => result.policy) ? [...policyIds][0] : null,
    });
  }
  return resolvedByMonth;
}

export async function buildWorkerMonthlyCoverageHistory(
  workerId: string,
  offset: number,
  limit: number,
  now = new Date(),
): Promise<WorkerMonthlyCoverageHistory> {
  if (!Number.isInteger(offset) || offset < 0) throw new Error("History offset must be a non-negative integer.");
  if (!Number.isInteger(limit) || limit < 1 || limit > HISTORY_PAGE_LIMIT) {
    throw new Error(`History limit must be between 1 and ${HISTORY_PAGE_LIMIT}.`);
  }

  const { year: currentYear, month: currentMonth } = getZonedDateParts(now, getSystemTimeZone());
  const currentOrdinal = toOrdinal(currentYear, currentMonth);
    const [benefitsRead, scansRead, hoursRead, chargeConfigsRead, historicalEeAccountsRead, dependentStartRead] = await Promise.allSettled([
    storage.trust.wmb.getWorkerBenefitPresence(workerId),
    storage.wmbScanQueue.getWorkerCoverageHistoryScans(workerId),
    storage.workerHours.getWorkerHoursMonthly(workerId),
    storage.pluginConfigs.search("charge", { pluginId: "sitespecific-bao-ee-contribution" }),
      storage.baoLedger.getBaoEeAccountIdsByWorker(workerId),
    storage.trust.wmb.getSubscriberDependentHistoryStart(workerId, { year: currentYear, month: currentMonth }),
  ]);
  let partial = [benefitsRead, scansRead, hoursRead, chargeConfigsRead, historicalEeAccountsRead].some((result) => result.status === "rejected");
  const dependentHistoryAvailable = dependentStartRead.status === "fulfilled" && dependentStartRead.value.available;
  if (!dependentHistoryAvailable) partial = true;
  const benefitRows = benefitsRead.status === "fulfilled" ? benefitsRead.value : [];
  const scanRows = scansRead.status === "fulfilled" ? scansRead.value : [];
  const monthlyHours = hoursRead.status === "fulfilled" ? hoursRead.value : [];
  const contributionConfigs = chargeConfigsRead.status === "fulfilled"
    ? chargeConfigsRead.value.flatMap(({ config, subsidiary }) => {
        const accountId = (subsidiary as { account?: string | null } | null)?.account;
        return accountId ? [{ configId: config.id, accountId }] : [];
      })
    : [];
  const accountIds = Array.from(new Set([
    ...contributionConfigs.map(({ accountId }) => accountId),
    ...(historicalEeAccountsRead.status === "fulfilled" ? historicalEeAccountsRead.value : []),
  ]));
  const chargeConfigIds = Array.from(new Set(contributionConfigs.map(({ configId }) => configId)));

  let chargeRows: MonthlyCharge[] = [];
  if (accountIds.length) {
    try {
      chargeRows = await storage.baoLedger.getMonthlyAccountHistoryByEntityAndAccount(
        "worker",
        workerId,
        accountIds,
        chargeConfigIds,
      );
    } catch {
      partial = true;
    }
  }
  const chargeHistory = deriveChargeHistory(chargeRows);
  const rowsByHoursOrdinal = new Map<number, MonthlyHours[]>();
  if (hoursRead.status === "fulfilled") {
    for (const row of monthlyHours as MonthlyHours[]) {
      const ordinal = toOrdinal(Number(row.year), Number(row.month));
      if (!Number.isFinite(ordinal)) continue;
      const rows = rowsByHoursOrdinal.get(ordinal) ?? [];
      rows.push(row);
      rowsByHoursOrdinal.set(ordinal, rows);
    }
  }
  const hoursByOrdinal = new Map<number, MonthlyHoursEvidence>(
    Array.from(rowsByHoursOrdinal, ([ordinal, rows]) => [ordinal, aggregateEmployerHours(rows)]),
  );

  const earliestOrdinals = [
    ...(dependentStartRead.status === "fulfilled" && dependentStartRead.value.earliest
      ? [toOrdinal(dependentStartRead.value.earliest.year, dependentStartRead.value.earliest.month)] : []),
    ...benefitRows.map((row) => toOrdinal(row.year, row.month)),
    ...scanRows.map((row) => toOrdinal(row.year, row.month)),
    ...Array.from(hoursByOrdinal.keys(), (workOrdinal) => workOrdinal + 3),
    ...chargeRows.map((row) => monthOrdinalFromYmd(`${row.ym}-01`)),
  ].filter((ordinal) => ordinal <= currentOrdinal);
  const total = earliestOrdinals.length === 0
    ? 0
    : Math.max(0, currentOrdinal - Math.min(...earliestOrdinals) + 1);
  const allOrdinals = Array.from({ length: total }, (_, index) => currentOrdinal - index);
  const pageOrdinals = allOrdinals.slice(offset, offset + limit);
  let dependentRows: SubscriberDependentHistoryRow[] = [];
  let dependentCoverageAvailable = false;
  if (pageOrdinals.length) {
    try {
      const evidence = await storage.trust.wmb.getSubscriberDependentHistory(workerId, pageOrdinals.map(fromOrdinal));
      dependentCoverageAvailable = evidence.available;
      dependentRows = evidence.rows;
    } catch {
      // A failed dependent read never turns into an empty successful answer.
    }
    if (!dependentCoverageAvailable) partial = true;
  }
  const dependentsByMonth = new Map<number, SubscriberDependentHistoryRow[]>();
  for (const row of dependentRows) {
    const ordinal = toOrdinal(row.year, row.month);
    const rows = dependentsByMonth.get(ordinal) ?? [];
    rows.push(row);
    dependentsByMonth.set(ordinal, rows);
  }

  let thresholds = new Map<number, { employerId: string | null; policyId: string | null }>();
  let policyResolutionAvailable = true;
  if (pageOrdinals.length) {
    try {
      thresholds = await getPolicyThresholdDefaults(workerId, pageOrdinals, monthlyHours);
    } catch {
      partial = true;
      policyResolutionAvailable = false;
    }
  }

  const defaultsByPolicy = new Map<string, Promise<number>>();
  const employerReads = new Map<string, Promise<any>>();
  let mshRead: Promise<any[]> | undefined;
  let currentHoursRead: Promise<any[]> | undefined;
  const thresholdsReads: BaoThresholdReads = {
    getEmployer: (id) => {
      let result = employerReads.get(id);
      if (!result) {
        result = storage.employers.getEmployer(id);
        employerReads.set(id, result);
      }
      return result;
    },
    getWorkerMsh: () => (mshRead ??= storage.workerMsh.getWorkerMsh(workerId)),
    getWorkerHoursCurrent: () => (currentHoursRead ??= storage.workerHours.getWorkerHoursCurrent(workerId)),
    getWorkerHoursMonthly: async () => monthlyHours,
  };
  const defaultForPolicy = (policyId: string | null) => {
    if (!policyId) return Promise.resolve(DEFAULT_THRESHOLD);
    let result = defaultsByPolicy.get(policyId);
    if (!result) {
      result = storage.pluginConfigs.search("trust-eligibility", { policy: policyId }).then((configs) => {
        const thresholdConfig = configs.find(({ config }) =>
          ["sitespecific-bao-threshold", "sitespecific-bao-buildup"].includes(config.pluginId),
        );
        const configured = Number((thresholdConfig?.config.data as Record<string, unknown> | undefined)?.defaultThreshold);
        return Number.isFinite(configured) && configured >= 0 ? configured : DEFAULT_THRESHOLD;
      });
      defaultsByPolicy.set(policyId, result);
    }
    return result;
  };

  // Import fallback is allowed only for a successful empty local read with NO
  // scan attempt. A pending/failed/unreadable attempt must remain visible.
  const importCandidates = benefitsRead.status === "fulfilled" && scansRead.status === "fulfilled"
    ? pageOrdinals.map(fromOrdinal).filter(({ year, month }) =>
      !benefitRows.some(row => row.year === year && row.month === month) &&
      !scanRows.some(row => row.year === year && row.month === month))
    : [];
  const importedHistory = await resolveImportedHistory(workerId, importCandidates);
  const months: WorkerMonthlyCoverageHistoryMonth[] = [];
  for (const ordinal of pageOrdinals) {
    const { year, month } = fromOrdinal(ordinal);
    const source = fromOrdinal(ordinal - 3);
    const recorded = benefitRows.some(row => row.year === year && row.month === month);
    let decision: ScanDecision = recorded ? { status: "active", reasons: [] }
      : benefitsRead.status === "fulfilled" && scansRead.status === "fulfilled"
      ? scanDecisionForMonth(scanRows, benefitRows, year, month)
      : { status: "unknown" as const, reasons: ["Coverage records could not be loaded."] };
    const scansForMonth = scanRows.filter(row => row.year === year && row.month === month);
    let decisionSource: CoverageDecisionSource = recorded ? "recorded"
      : decision.status === "inactive" ? "scan"
      : decision.reasons.includes("A coverage scan is still in progress.") ? "pending" : "unavailable";
    let decisionExplanation = decision.status === "unknown" ? decision.reasons.join(" · ") : undefined;
    if (decision.status === "unknown" && !scansForMonth.length && importedHistory.has(ordinal)) {
      const authority = importedHistory.get(ordinal)!;
      if (authority.state === "verified") {
        decision = { status: "inactive", reasons: [] };
        decisionSource = "import";
        decisionExplanation = IMPORTED_COVERAGE_NOTE;
      } else {
        decisionExplanation = authority.explanation;
      }
    }
    const benefits = classifyBenefitPresence(benefitRows.filter((row) => row.year === year && row.month === month));
    const sourceHours = hoursRead.status === "fulfilled"
      ? hoursByOrdinal.get(toOrdinal(source.year, source.month)) ?? { employers: [], reported: 0 }
      : null;
    let required: number | null = null;
    if (sourceHours && policyResolutionAvailable) {
      const resolved = thresholds.get(ordinal) ?? { employerId: null, policyId: null };
      try {
        const defaultThreshold = await defaultForPolicy(resolved.policyId);
        const asOfYmd = lastDayOfMonthYmd(year, month);
        let threshold = await resolveBaoThreshold(
          workerId,
          resolved.employerId ?? undefined,
          asOfYmd,
          defaultThreshold,
          thresholdsReads,
        );
        // Ambiguous historic employers: do not substitute today's home or
        // current-active employer. Use the lowest applicable requirement from
        // employers that actually reported hours in this source work month.
        if (!resolved.employerId) {
          const candidates = Array.from(new Set(monthlyHours
            .filter((row) => Number(row.year) === source.year && Number(row.month) === source.month)
            .map((row) => row.employerId)
            .filter((id): id is string => !!id)));
          if (candidates.length) {
            const found = await Promise.all(candidates.map((id) =>
              resolveBaoThreshold(workerId, id, asOfYmd, defaultThreshold, thresholdsReads)));
            threshold = found.reduce((lowest, candidate) =>
              candidate.threshold < lowest.threshold ? candidate : lowest);
          }
        }
        required = threshold.threshold;
      } catch {
        partial = true;
      }
    }
    const hours: WorkerMonthlyCoverageHistoryMonth["hours"] =
      sourceHours || required !== null
        ? { reported: sourceHours?.reported ?? null, required }
        : null;
    const ym = `${year}-${String(month).padStart(2, "0")}`;
    months.push({
      coverageMonth: { year, month, label: coverageMonthLabel(year, month) },
      workMonth: { year: source.year, month: source.month, label: coverageMonthLabel(source.year, source.month) },
      employerHours: sourceHours?.employers ?? null,
      hours,
      ...decision,
      decisionSource,
      decisionExplanation,
      medical: benefits.medical,
      dental: benefits.dental,
      other: benefits.other,
      medicalBenefitIcons: benefits.medicalBenefitIcons,
      dentalBenefitIcons: benefits.dentalBenefitIcons,
      otherBenefitIcons: benefits.otherBenefitIcons,
      charge: chargeHistory.showCharges ? chargeHistory.charges.get(ym) ?? "0.00" : null,
      dependentCoverage: dependentCoverageAvailable
        ? { state: "available", dependents: groupDependentCoverage(dependentsByMonth.get(ordinal) ?? []) }
        : { state: "unavailable", dependents: null },
    });
  }
  return { months, total, showCharges: chargeHistory.showCharges, partial, dependentHistoryAvailable };
}