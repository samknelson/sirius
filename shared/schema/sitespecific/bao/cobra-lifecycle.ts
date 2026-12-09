import { addDaysYmd, addMonthsYmd, COBRA_GRACE_PERIOD_DAYS } from "./cobra";

export interface CobraMonthEvidence {
  ym: string;
  caseChargeCents: number;
  paymentCents: number;
  /** Statement allocations do not name a case. A competing positive entry,
   * including a closed case's premium, makes their attribution unprovable. */
  hasOtherObligation?: boolean;
}

/**
 * One statement month of COBRA-account evidence before case attribution.
 * Native = this case's `sitespecific-bao-cobra` premium and cleared allocations.
 * Imported = migrated S1 rows (`s1-import`) on the COBRA account, which name
 * no case: charges are non-payment rows, positive payment-referenced rows
 * (e.g. S1 COBRA Charge / Adjustment - Charge), and charge-directed payment
 * rows; payments are negative credit-payment rows.
 */
export interface CobraRawMonthEvidence {
  ym: string;
  /** Net native premium for this case; 0 when the month has no base premium. */
  nativeChargeCents: number;
  nativePaymentCents: number;
  /** Net imported S1 charges (non-payment, positive payment-backed, and charge-directed rows). */
  importedChargeCents: number;
  /** Net imported S1 credit-payment rows (negative non-charge payment rows). */
  importedPaymentCents: number;
  /** A positive non-imported entry that is not this case's premium. */
  hasOtherNativeObligation: boolean;
}

export interface CobraAttributedMonth extends CobraMonthEvidence {
  chargeSource: "native" | "imported" | "none";
  /** Imported charge ignored because a native premium bills the same month. */
  ignoredImportedChargeCents: number;
  /** Imported payment counted toward this case. */
  attributedImportedPaymentCents: number;
}

/**
 * Agreed rule (Dec 2026) for imported S1 COBRA history:
 * - A native premium wins its month; an imported charge in the same month is
 *   ignored (never double counted), imported payments still count.
 * - Otherwise a positive imported charge is this case's premium for the month.
 * - When another case of the covered person also covers the month, imported
 *   rows cannot be attributed: the month is flagged ambiguous for staff.
 */
export function attributeCobraMonth(
  raw: CobraRawMonthEvidence,
  sharedWithOtherCase: boolean,
): CobraAttributedMonth {
  const hasImported = raw.importedChargeCents !== 0 || raw.importedPaymentCents !== 0;
  const ambiguousImport = sharedWithOtherCase && hasImported;
  const importedPayment = ambiguousImport ? 0 : raw.importedPaymentCents;
  const base = {
    ym: raw.ym,
    paymentCents: raw.nativePaymentCents + importedPayment,
    hasOtherObligation: raw.hasOtherNativeObligation || ambiguousImport,
    attributedImportedPaymentCents: importedPayment,
  };
  if (raw.nativeChargeCents > 0) {
    return {
      ...base,
      caseChargeCents: raw.nativeChargeCents,
      chargeSource: "native",
      ignoredImportedChargeCents: Math.max(0, raw.importedChargeCents),
    };
  }
  if (!ambiguousImport && raw.importedChargeCents > 0) {
    return { ...base, caseChargeCents: raw.importedChargeCents, chargeSource: "imported", ignoredImportedChargeCents: 0 };
  }
  return { ...base, caseChargeCents: 0, chargeSource: "none", ignoredImportedChargeCents: 0 };
}

/** Case windows by month: effective month through the max-period month (open when null). */
export function cobraMonthSharedWithOtherCase(
  cases: ReadonlyArray<{ id: string; cobraEffectiveYmd: string; maxPeriodYmd: string | null }>,
  caseId: string,
  ym: string,
): boolean {
  return cases.some((c) => c.id !== caseId &&
    c.cobraEffectiveYmd.slice(0, 7) <= ym &&
    (!c.maxPeriodYmd || c.maxPeriodYmd.slice(0, 7) >= ym));
}

export interface CobraLifecycleInput {
  electedYmd: string | null;
  effectiveYmd: string;
  initialDeadlineYmd: string | null;
  maxPeriodYmd: string | null;
  todayYmd: string;
  currentClosed: boolean;
  restoredBenefits?: boolean;
  /** Migrated S1 cases: S1 had no initial-payment obligation or deadline.
   * Every month is a periodic obligation with ordinary grace. */
  migrated?: boolean;
  months: CobraMonthEvidence[];
}

export interface CobraLifecycleDecision {
  status?: "New" | "Pending First Payment" | "Enrolled" | "Delinquent" | "Closed";
  paymentStatus?: "paid" | "grace" | "delinquent" | null;
  initialSatisfied?: boolean;
  blockers: string[];
}

/** Policy: the initial obligation includes coverage start through election month.
 * Only a positive, case-attributed posted premium and sufficient cleared,
 * posted allocations in EACH statement month prove payment. Other credits and
 * other months cannot stand in for that evidence. No forfeiture is inferred.
 */
export function decideCobraLifecycle(input: CobraLifecycleInput): CobraLifecycleDecision {
  if (input.currentClosed) return { blockers: [] };
  if (input.maxPeriodYmd && input.todayYmd > input.maxPeriodYmd) {
    return { status: "Closed", blockers: [] };
  }
  if (!input.electedYmd) {
    return {
      status: input.restoredBenefits ? "Closed" : "New",
      paymentStatus: null,
      blockers: [],
    };
  }
  if (!input.migrated && !input.initialDeadlineYmd) return { blockers: ["Initial payment deadline is missing"] };
  const start = input.effectiveYmd.slice(0, 7);
  const election = input.electedYmd.slice(0, 7);
  // Migrated cases have no initial obligation window.
  const initialEnd = input.migrated ? "" : election > start ? election : start;
  const evidence = new Map(input.months.map((m) => [m.ym, m]));
  const blockers: string[] = input.months
    .filter((m) => m.ym >= start && m.ym <= input.todayYmd.slice(0, 7) && m.hasOtherObligation)
    .map((m) => `Payment attribution is ambiguous in ${m.ym}: other posted obligations share this statement month`);
  const unpaidInitial: string[] = [];
  // Statutory case periods bound this loop; malformed windows are refused.
  let count = 0;
  for (let ym = start; !input.migrated && ym <= initialEnd; ym = addMonthsYmd(`${ym}-01`, 1).slice(0, 7)) {
    if (++count > 60) return { blockers: ["Initial obligation exceeds supported case period"] };
    const month = evidence.get(ym);
    if (!month || month.caseChargeCents <= 0) blockers.push(`No posted case premium for ${ym}`);
    else if (month.paymentCents < month.caseChargeCents) unpaidInitial.push(ym);
  }
  if (blockers.length) return { blockers, initialSatisfied: false };
  const initialSatisfied = unpaidInitial.length === 0;
  const unpaid = input.months.filter((m) =>
    m.ym >= start && m.ym <= input.todayYmd.slice(0, 7) &&
    m.caseChargeCents > 0 && m.paymentCents < m.caseChargeCents,
  );
  const overdue = unpaid.some((m) => {
    let graceEnd = !input.migrated && m.ym <= initialEnd
      ? input.initialDeadlineYmd!
      : addDaysYmd(`${m.ym}-01`, COBRA_GRACE_PERIOD_DAYS);
    // Preserve the existing later-of-initial-and-periodic deadline policy,
    // but anchor periodic grace to the actual unpaid obligation's month.
    if (!input.migrated && input.initialDeadlineYmd! > graceEnd) graceEnd = input.initialDeadlineYmd!;
    return input.todayYmd > graceEnd;
  });
  return {
    status: overdue ? "Delinquent" : initialSatisfied ? "Enrolled" : "Pending First Payment",
    paymentStatus: overdue ? "delinquent" : unpaid.length ? "grace" : "paid",
    initialSatisfied,
    blockers,
  };
}
