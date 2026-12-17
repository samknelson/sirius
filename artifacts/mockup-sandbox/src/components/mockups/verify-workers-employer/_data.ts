export interface WorkerView {
  workerId: string;
  name: string | null;
  birthDate?: string | null;
  ssnLast4: string | null;
}

export interface EarlierUploadView {
  wizardId: string;
  year: number;
  month: number;
  monthLabel: string;
  href: string;
}

export interface ImpactView {
  scenario: string | null;
  workerRecord: string[];
  hours: string;
  benefits: string;
  employerBalance: string;
  followUp: string | null;
  stop: { reason: string | null; resolve: string } | null;
  hoursValue: number;
  billedValue: string | null;
  benefitMonthLabel: string;
  workerDependent: boolean;
}

export interface RowView {
  rowIndex: number;
  rowReference: string;
  ssnMasked: string;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  scenario: "A" | "B" | "C" | "D" | "new_worker" | "exact";
  scenarioLabel: string;
  plainIssueTag: string;
  plainSummary: string;
  flagged: boolean;
  level: "strong" | "medium" | null;
  reasons: string[];
  impact: ImpactView;
  employerNote: string | null;
  minimalEmployerPanel?: boolean;
  hardReject?: boolean;
  earlierUploads?: EarlierUploadView[];
  target: WorkerView | null;
  workers: WorkerView[];
  stopped: boolean;
  options: string[];
  canUploadDocument: boolean;
  decision: { kind: string; label: string; byStaff: boolean; decidedAt: string } | null;
}

export const FUND_CONTACT = {
  phone: "(415) 555-0192",
  email: "eligibility@baofund.example.org",
};

export const SCAN_META = {
  mode: "stop_and_resolve" as const,
  checkedRows: 48,
  completedAt: "2026-12-16T14:22:00Z",
  workMonth: "Nov 2026",
};

export const INITIAL_ROWS: RowView[] = [
  {
    rowIndex: 3,
    rowReference: "Row 4",
    ssnMasked: "***-**-4821",
    firstName: "Maria",
    lastName: "Alvarez",
    dateOfBirth: "1986-07-14",
    scenario: "A",
    scenarioLabel: "Scenario A: Same worker, different SSN",
    plainIssueTag: "SSN mismatch",
    plainSummary: "Name and date of birth match Maria Alvarez on file, but the SSN in your file ends in 4821 instead of 1904.",
    flagged: true,
    level: "strong",
    reasons: [
      "Name and birth date strongly match Maria Alvarez (SSN ending 1904) whom your organization has reported before.",
      "This upload cannot be processed until the SSN mismatch is corrected or confirmed.",
    ],
    impact: {
      scenario: "Scenario A: Same worker, different SSN",
      workerRecord: [
        "Posts to Maria Alvarez",
        "Adds Reported SSN ending 4821 as an alternate ID",
      ],
      hours: "160 hours for Nov 2026 go to Maria Alvarez",
      benefits: "Counts toward Maria Alvarez's eligibility for Jan 2027",
      employerBalance: "$2,480.00 billed now. Same as if this row had matched exactly.",
      followUp: "Fund review item open: Employer is waiting.",
      stop: {
        reason: "The SSN ending 4821 differs from the SSN on file (ending 1904) for Maria Alvarez.",
        resolve: "Fix the file and upload it again, or open other ways to resolve this.",
      },
      hoursValue: 160,
      billedValue: "2480.00",
      benefitMonthLabel: "Jan 2027",
      workerDependent: false,
    },
    employerNote: null,
    hardReject: false,
    earlierUploads: [
      { wizardId: "w-oct", year: 2026, month: 10, monthLabel: "Oct 2026", href: "#oct" },
      { wizardId: "w-sep", year: 2026, month: 9, monthLabel: "Sep 2026", href: "#sep" },
    ],
    target: { workerId: "wk-101", name: "Maria Alvarez", birthDate: "1986-07-14", ssnLast4: "1904" },
    workers: [{ workerId: "wk-101", name: "Maria Alvarez", birthDate: "1986-07-14", ssnLast4: "1904" }],
    stopped: true,
    options: ["fix_file", "acknowledge_a"],
    canUploadDocument: false,
    decision: null,
  },
  {
    rowIndex: 8,
    rowReference: "Row 9",
    ssnMasked: "***-**-7732",
    firstName: "David",
    lastName: "Chen",
    dateOfBirth: "1991-03-22",
    scenario: "B",
    scenarioLabel: "Scenario B: Possible changed SSN",
    plainIssueTag: "SSN changed?",
    plainSummary: "Matches David Chen (SSN ending 3318) from earlier uploads, but this row reports a different SSN ending in 7732.",
    flagged: true,
    level: "strong",
    reasons: [
      "Name and birth date match David Chen (SSN ending 3318), who was previously reported with a temporary or changed SSN.",
      "Confirm whether David Chen's SSN changed or whether this is a different worker.",
    ],
    impact: {
      scenario: "Scenario B: Possible changed SSN",
      workerRecord: [
        "Posts to David Chen",
        "Adds Reported SSN ending 7732 as an alternate ID",
      ],
      hours: "144 hours for Nov 2026 go to David Chen",
      benefits: "Counts toward David Chen's eligibility for Jan 2027",
      employerBalance: "$2,232.00 billed now. Same as if this row had matched exactly.",
      followUp: "Fund review item open: Employer is waiting.",
      stop: {
        reason: "Confirm whether the SSN changed for David Chen or this is a new person.",
        resolve: "Fix the file and upload it again, or open other ways to resolve this.",
      },
      hoursValue: 144,
      billedValue: "2232.00",
      benefitMonthLabel: "Jan 2027",
      workerDependent: false,
    },
    employerNote: null,
    hardReject: false,
    target: { workerId: "wk-102", name: "David Chen", birthDate: "1991-03-22", ssnLast4: "3318" },
    workers: [{ workerId: "wk-102", name: "David Chen", birthDate: "1991-03-22", ssnLast4: "3318" }],
    stopped: true,
    options: ["fix_file", "ssn_changed", "create_new_b"],
    canUploadDocument: true,
    decision: null,
  },
  {
    rowIndex: 13,
    rowReference: "Row 14",
    ssnMasked: "***-**-6109",
    firstName: "Robert",
    lastName: "Taylor",
    dateOfBirth: "1979-11-05",
    scenario: "new_worker",
    scenarioLabel: "Possible existing worker",
    plainIssueTag: "Possible duplicate",
    plainSummary: "Looks similar to Rob Taylor (born 1979-11-05) on file, but the SSN is not yet in our records.",
    flagged: true,
    level: "medium",
    reasons: [
      "Similar name and same birth date as Rob Taylor (SSN ending 2044) whom your organization has reported before.",
    ],
    impact: {
      scenario: null,
      workerRecord: ["Creates a new worker"],
      hours: "120 hours for Nov 2026 go to a new worker",
      benefits: "Counts toward the new worker's eligibility for Jan 2027",
      employerBalance: "$1,860.00 billed now. Same as if this row had matched exactly.",
      followUp: "Fund review item open: Employer is waiting.",
      stop: {
        reason: "This row may be a duplicate of Rob Taylor. Check the spreadsheet or confirm it is a new worker.",
        resolve: "Fix the file and upload it again, or open other ways to resolve this.",
      },
      hoursValue: 120,
      billedValue: "1860.00",
      benefitMonthLabel: "Jan 2027",
      workerDependent: false,
    },
    employerNote: null,
    hardReject: false,
    target: { workerId: "wk-103", name: "Rob Taylor", birthDate: "1979-11-05", ssnLast4: "2044" },
    workers: [{ workerId: "wk-103", name: "Rob Taylor", birthDate: "1979-11-05", ssnLast4: "2044" }],
    stopped: true,
    options: ["fix_file", "create_new_possible_dup"],
    canUploadDocument: false,
    decision: null,
  },
  {
    rowIndex: 18,
    rowReference: "Row 19",
    ssnMasked: "***-**-0000",
    firstName: "Elena",
    lastName: "Morales",
    dateOfBirth: "1994-02-18",
    scenario: "C",
    scenarioLabel: "Scenario C: Invalid SSN",
    plainIssueTag: "Invalid SSN",
    plainSummary: "The SSN on this row (***-**-0000) is not a valid Social Security Number and must be corrected in your spreadsheet.",
    flagged: true,
    level: "strong",
    reasons: [
      "The reported SSN is invalid and cannot be posted.",
    ],
    impact: {
      scenario: "Scenario C: Invalid SSN",
      workerRecord: ["Row cannot be posted: fix the file and upload it again"],
      hours: "88 hours for Nov 2026 go to no worker (rejected)",
      benefits: "Counts toward no worker (rejected)'s eligibility for Jan 2027",
      employerBalance: "$1,364.00 billed now. Same as if this row had matched exactly.",
      followUp: null,
      stop: {
        reason: "This row has an invalid SSN and must be fixed in your spreadsheet before uploading again.",
        resolve: "Fix the file and upload it again.",
      },
      hoursValue: 88,
      billedValue: "1364.00",
      benefitMonthLabel: "Jan 2027",
      workerDependent: false,
    },
    employerNote: null,
    hardReject: true,
    target: null,
    workers: [],
    stopped: true,
    options: ["fix_file"],
    canUploadDocument: false,
    decision: null,
  },
  {
    rowIndex: 22,
    rowReference: "Row 23",
    ssnMasked: "***-**-8845",
    firstName: "James",
    lastName: "Brooks",
    dateOfBirth: "1982-09-30",
    scenario: "D",
    scenarioLabel: "Scenario D: Matched existing worker",
    plainIssueTag: "Matched · Info only",
    plainSummary: "Matched to an existing worker in fund records. No action is required from you.",
    flagged: true,
    level: null,
    reasons: [],
    impact: {
      scenario: null,
      workerRecord: ["Posts to an existing worker"],
      hours: "160 hours for Nov 2026 go to an existing worker",
      benefits: "Counts toward an existing worker's eligibility for Jan 2027",
      employerBalance: "$2,480.00 billed now. Same as if this row had matched exactly.",
      followUp: null,
      stop: null,
      hoursValue: 160,
      billedValue: "2480.00",
      benefitMonthLabel: "Jan 2027",
      workerDependent: false,
    },
    employerNote: "We matched this row to an existing worker. The fund may follow up.",
    minimalEmployerPanel: true,
    hardReject: false,
    target: null,
    workers: [],
    stopped: false,
    options: [],
    canUploadDocument: false,
    decision: null,
  },
];

export const AUTOMATIC_ROWS = [
  {
    rowIndex: 1,
    rowReference: "Row 2",
    name: "Sofia Patel",
    ssnMasked: "***-**-5412",
    summary: "Posts to Sofia Patel; Saves \"Sofia Patel\" as another name the worker is known by",
  },
  {
    rowIndex: 10,
    rowReference: "Row 11",
    name: "Kevin O'Connor",
    ssnMasked: "***-**-9183",
    summary: "Posts to Kevin OConnor; Matched through an alternate ID",
  },
];

export function formatFundContactLine(rowReference: string): string {
  return `Questions? Contact the fund at ${FUND_CONTACT.phone} / ${FUND_CONTACT.email} and mention ${rowReference} of this upload.`;
}
