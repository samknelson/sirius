export interface WorkerSummary {
  id: string;
  name: string | null;
  siriusId: string | null;
  ssnLast4: string | null;
  birthDate: string | null;
}

export interface UploadedSummary {
  name: string | null;
  ssnLast4: string | null;
  dateOfBirth: string | null;
}

export interface ReviewListItem {
  id: string;
  scenario: "A" | "B" | "C" | "D" | "new_worker";
  scenarioLabel: string;
  plainTag: string;
  reason: string | null;
  employerId: string | null;
  employerName: string | null;
  wizardId: string | null;
  rowIndex: number | null;
  uploadMonthLabel: string;
  uploaded: UploadedSummary;
  worker: WorkerSummary | null;
  employerWaiting: boolean;
  employerAcknowledgment?: {
    userName: string;
    userEmail: string;
    acknowledgedAt: string;
  } | null;
  documentAttached?: boolean | null;
  daysOpen: number;
}

export interface CandidateView extends WorkerSummary {
  level: "strong" | "medium";
  reasons: string[];
}

export const REVIEW_LIST_ITEMS: ReviewListItem[] = [
  {
    id: "1df3c648-f25e-494f-ab29-3d9aa9bcf6ba",
    scenario: "A",
    scenarioLabel: "Scenario A: apparent SSN keying error",
    plainTag: "SSN mismatch",
    reason: "Which SSN is right? Uploaded SSN differs by two digits from the worker on file.",
    employerId: "emp-1",
    employerName: "Pacific Bay Construction",
    wizardId: "wiz-nov-1",
    rowIndex: 3,
    uploadMonthLabel: "Nov 2026",
    uploaded: { name: "Maria Alvarez", ssnLast4: "4821", dateOfBirth: "1986-07-14" },
    worker: { id: "wk-101", name: "Maria Alvarez", siriusId: "41820", ssnLast4: "1904", birthDate: "1986-07-14" },
    employerWaiting: true,
    employerAcknowledgment: {
      userName: "Jordan Morales",
      userEmail: "j.morales@pacificbay.example.com",
      acknowledgedAt: "Dec 16, 2026 2:18 PM",
    },
    documentAttached: null,
    daysOpen: 2,
  },
  {
    id: "9a7b2c10-12a4-4f10-8a11-77e9d1a00210",
    scenario: "B",
    scenarioLabel: "Scenario B: genuinely changed SSN",
    plainTag: "SSN changed",
    reason: "Employer reported an SSN change for an existing worker.",
    employerId: "emp-2",
    employerName: "Harbor Mechanical LLC",
    wizardId: "wiz-nov-2",
    rowIndex: 8,
    uploadMonthLabel: "Nov 2026",
    uploaded: { name: "David Chen", ssnLast4: "7732", dateOfBirth: "1991-03-22" },
    worker: { id: "wk-102", name: "David Chen", siriusId: "52904", ssnLast4: "3318", birthDate: "1991-03-22" },
    employerWaiting: true,
    employerAcknowledgment: null,
    documentAttached: true,
    daysOpen: 1,
  },
  {
    id: "4e81d0a5-7b30-4c91-b001-1290ffaa3921",
    scenario: "new_worker",
    scenarioLabel: "Possible duplicate",
    plainTag: "Possible duplicate",
    reason: "Similar name and same birth date as an existing worker; new SSN not yet on file.",
    employerId: "emp-1",
    employerName: "Pacific Bay Construction",
    wizardId: "wiz-nov-1",
    rowIndex: 13,
    uploadMonthLabel: "Nov 2026",
    uploaded: { name: "Robert Taylor", ssnLast4: "6109", dateOfBirth: "1979-11-05" },
    worker: null,
    employerWaiting: false,
    employerAcknowledgment: null,
    documentAttached: null,
    daysOpen: 5,
  },
  {
    id: "7c2f1900-44ab-4091-9e12-cc33a8120911",
    scenario: "B",
    scenarioLabel: "Scenario B: genuinely changed SSN",
    plainTag: "SSN changed",
    reason: "Direct employer SSN change report awaiting verification.",
    employerId: "emp-3",
    employerName: "Golden Gate Glazing",
    wizardId: null,
    rowIndex: null,
    uploadMonthLabel: "Direct report",
    uploaded: { name: "Elena Morales", ssnLast4: "9044", dateOfBirth: "1994-02-18" },
    worker: { id: "wk-104", name: "Elena Morales", siriusId: "60118", ssnLast4: "0012", birthDate: "1994-02-18" },
    employerWaiting: false,
    employerAcknowledgment: null,
    documentAttached: false,
    daysOpen: 6,
  },
  {
    id: "2b08e112-8f77-4231-a8d0-0019b772e114",
    scenario: "D",
    scenarioLabel: "Scenario D: name variation",
    plainTag: "Name variation",
    reason: "Exact SSN match, uploaded name differs from primary name on file.",
    employerId: "emp-4",
    employerName: "Sierra Drywall Inc.",
    wizardId: "wiz-oct-9",
    rowIndex: 22,
    uploadMonthLabel: "Oct 2026",
    uploaded: { name: "James T. Brooks", ssnLast4: "8845", dateOfBirth: "1982-09-30" },
    worker: { id: "wk-105", name: "Jim Brooks", siriusId: "39042", ssnLast4: "8845", birthDate: "1982-09-30" },
    employerWaiting: false,
    employerAcknowledgment: null,
    documentAttached: null,
    daysOpen: 9,
  },
];

export const CASE_DETAIL = {
  ...REVIEW_LIST_ITEMS[0],
  status: "open" as "open" | "closed",
  heldRow: false,
  upload: {
    wizardId: "wiz-nov-1",
    href: "#upload",
  },
  reportedSsns: [
    { id: "rep-1", last4: "4821", matchesUpload: true },
    { id: "rep-2", last4: "4812", matchesUpload: false },
  ],
  candidates: [
    {
      id: "wk-101",
      name: "Maria Alvarez",
      siriusId: "41820",
      ssnLast4: "1904",
      birthDate: "1986-07-14",
      level: "strong" as const,
      reasons: ["Exact name and birth date match", "Previously reported by Pacific Bay Construction (Oct 2026, Sep 2026)"],
    },
    {
      id: "wk-209",
      name: "Maria E. Alvarez",
      siriusId: "48311",
      ssnLast4: "8821",
      birthDate: "1986-07-19",
      level: "medium" as const,
      reasons: ["Similar name", "Birth date within 5 days"],
    },
  ] as CandidateView[],
};
