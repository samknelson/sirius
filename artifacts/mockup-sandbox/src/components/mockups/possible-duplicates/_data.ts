export type DupLevel = "same_worker" | "strong" | "medium";

export const LEVEL_LABELS: Record<DupLevel, string> = {
  same_worker: "Same worker",
  strong: "Strong match",
  medium: "Medium match",
};

export interface PairWorker {
  id: string;
  name: string;
  siriusId: string | null;
  ssnLast4: string | null;
  birthDate: string | null;
  email: string | null;
  hoursRows: number;
  firstHoursMonth: string | null;
  lastHoursMonth: string | null;
  employerCount: number;
  benefitRows: number;
  lastBenefitMonth: string | null;
  electionCount: number;
  loginCount: number;
}

export interface DuplicatePair {
  id: string;
  level: DupLevel;
  workerA: PairWorker;
  workerB: PairWorker;
  reasons: string[];
  firstSeen: string;
  noLongerMatches?: boolean;
}

export const PAIRS_DATA: DuplicatePair[] = [
  {
    id: "pair-1",
    level: "same_worker",
    workerA: {
      id: "c79175c7-98f1-46e2-9fbf-bc41ed2e2ffc",
      name: "Carlos Mendoza",
      siriusId: "41820",
      ssnLast4: "4821",
      birthDate: "1986-07-14",
      email: "c.mendoza@example.com",
      hoursRows: 38,
      firstHoursMonth: "2023-09",
      lastHoursMonth: "2026-11",
      employerCount: 2,
      benefitRows: 34,
      lastBenefitMonth: "2026-12",
      electionCount: 2,
      loginCount: 1,
    },
    workerB: {
      id: "f6c6f959-451f-48e5-a4e9-a44c9256c458",
      name: "Carlos A. Mendoza",
      siriusId: "68412",
      ssnLast4: "4821",
      birthDate: "1986-07-14",
      email: null,
      hoursRows: 2,
      firstHoursMonth: "2026-10",
      lastHoursMonth: "2026-11",
      employerCount: 1,
      benefitRows: 0,
      lastBenefitMonth: null,
      electionCount: 0,
      loginCount: 0,
    },
    reasons: ["Exact SSN match", "Same date of birth", "Middle initial added on second record"],
    firstSeen: "Dec 15, 2026 3:14 AM",
  },
  {
    id: "pair-2",
    level: "strong",
    workerA: {
      id: "wk-201",
      name: "Patricia O'Neal",
      siriusId: "39104",
      ssnLast4: "3318",
      birthDate: "1990-04-08",
      email: "poneal@example.com",
      hoursRows: 29,
      firstHoursMonth: "2024-05",
      lastHoursMonth: "2026-11",
      employerCount: 1,
      benefitRows: 25,
      lastBenefitMonth: "2026-12",
      electionCount: 1,
      loginCount: 1,
    },
    workerB: {
      id: "wk-202",
      name: "Patricia ONeal",
      siriusId: "69110",
      ssnLast4: "3381",
      birthDate: "1990-04-08",
      email: null,
      hoursRows: 1,
      firstHoursMonth: "2026-11",
      lastHoursMonth: "2026-11",
      employerCount: 1,
      benefitRows: 0,
      lastBenefitMonth: null,
      electionCount: 0,
      loginCount: 0,
    },
    reasons: ["Same name (punctuation variation)", "Same date of birth", "SSN transposed last two digits (3318 vs 3381)"],
    firstSeen: "Dec 14, 2026 3:12 AM",
  },
  {
    id: "pair-3",
    level: "strong",
    workerA: {
      id: "wk-301",
      name: "David Chen",
      siriusId: "52904",
      ssnLast4: "7732",
      birthDate: "1991-03-22",
      email: "dchen@example.com",
      hoursRows: 18,
      firstHoursMonth: "2025-04",
      lastHoursMonth: "2026-11",
      employerCount: 2,
      benefitRows: 16,
      lastBenefitMonth: "2026-12",
      electionCount: 1,
      loginCount: 1,
    },
    workerB: {
      id: "wk-302",
      name: "David Chen",
      siriusId: null,
      ssnLast4: null,
      birthDate: "1991-03-22",
      email: null,
      hoursRows: 0,
      firstHoursMonth: null,
      lastHoursMonth: null,
      employerCount: 0,
      benefitRows: 0,
      lastBenefitMonth: null,
      electionCount: 0,
      loginCount: 0,
    },
    reasons: ["Exact name and birth date match", "Second record has no SSN"],
    firstSeen: "Dec 11, 2026 3:15 AM",
  },
  {
    id: "pair-4",
    level: "medium",
    workerA: {
      id: "wk-401",
      name: "Robert Taylor",
      siriusId: "28119",
      ssnLast4: "6109",
      birthDate: "1979-11-05",
      email: "rtaylor@example.com",
      hoursRows: 52,
      firstHoursMonth: "2022-01",
      lastHoursMonth: "2026-11",
      employerCount: 3,
      benefitRows: 48,
      lastBenefitMonth: "2026-12",
      electionCount: 2,
      loginCount: 1,
    },
    workerB: {
      id: "wk-402",
      name: "Rob Taylor",
      siriusId: "64002",
      ssnLast4: "2044",
      birthDate: "1979-11-05",
      email: null,
      hoursRows: 4,
      firstHoursMonth: "2026-08",
      lastHoursMonth: "2026-11",
      employerCount: 1,
      benefitRows: 2,
      lastBenefitMonth: "2026-11",
      electionCount: 1,
      loginCount: 0,
    },
    reasons: ["Nickname match (Robert / Rob)", "Same date of birth"],
    firstSeen: "Dec 9, 2026 3:10 AM",
    noLongerMatches: true,
  },
];

export const S1_LEFTOVERS = [
  {
    workerId: "left-1",
    name: "Samuel Rivera",
    siriusId: "61004",
    birthDate: "1988-02-19",
    s1Ids: ["S1-90412"],
    s1DeletedAt: "Nov 28, 2026 11:02 AM",
  },
  {
    workerId: "left-2",
    name: "Denise Park",
    siriusId: "61088",
    birthDate: "1993-08-03",
    s1Ids: ["S1-91208"],
    s1DeletedAt: null,
  },
];

export const MERGE_PREVIEW_MOCK = {
  keep: PAIRS_DATA[0].workerA,
  remove: PAIRS_DATA[0].workerB,
  sameSsn: true,
  blocks: [
    {
      code: "hours_conflict",
      message: "Both workers have different hours for Nov 2026 at Pacific Bay Construction (160 hrs vs 152 hrs). Delete or reconcile the duplicate row before merging.",
      keptValue: "160 hrs · Nov 2026 · Pacific Bay Construction",
      duplicateValue: "152 hrs · Nov 2026 · Pacific Bay Construction",
    },
  ],
  warnings: [
    { code: "alias_saved", message: "The duplicate's name \"Carlos A. Mendoza\" will be saved as an alternate name on Carlos Mendoza." },
  ],
  notices: [
    { code: "s1_id", message: "Duplicate Sirius ID 68412 will be retired and logged in the merge report." },
    { code: "pair_close", message: "The open Possible Duplicate Workers pair will close automatically." },
  ],
  moves: [
    { label: "Monthly hours rows", count: 1 },
    { label: "Employer history entries", count: 1 },
    { label: "Wizards naming duplicate", count: 2 },
    { label: "Worker notes & logs", count: 3 },
  ],
  drops: [
    { reason: "Identical Oct 2026 hours row at Pacific Bay Construction (160 hrs)", detail: "year: 2026, month: 10, hours: 160" },
  ],
  balances: [
    { owner: "Pacific Bay Construction", account: "BAO Employer Contributions", balance: "$4,820.00", entries: 14 },
  ],
};
