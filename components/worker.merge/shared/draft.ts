import type { WorkerMergePreview, WorkerMergeResult } from "./worker-merge";

export const mergeSteps = {
  pick: "Workers",
  identity: "Identity",
  contacts: "Contacts",
  employment: "Employment & benefits",
  finance: "Reconciliation",
  review: "Review",
  confirm: "Confirm",
  results: "Results",
};
export type Stage = keyof typeof mergeSteps;
export type SectionId = Exclude<Stage, "pick" | "review" | "confirm" | "results">;
export type Choices = Record<string, { option: string; value?: string }>;
export interface Decision {
  id: string;
  section: SectionId;
  title: string;
  keep: string;
  remove: string;
  options: { id: string; label: string; input?: "date" | "number"; min?: string; max?: string }[];
  refusal?: string;
  outcome?: string;
}
export interface Correction {
  source: string;
  entries: string[];
  eaId: string;
  amount: string;
  statement: string;
  currency: string;
  entryId?: string;
}
export type MergePlan = WorkerMergePreview & {
  decisions: Decision[];
  corrections: Correction[];
  projected: WorkerMergePreview["balances"];
  sourceHash: string;
  choices: Choices;
  stale: boolean;
};
export type Receipt = WorkerMergeResult & { decisions: string[]; corrections: Correction[] };
export type Pair = { keepId: string; removeId: string };
export interface Draft {
  proposed?: Pair | null;
  sections?: SectionId[];
  owner: string;
  revision: number;
  keepId: string;
  removeId: string;
  choices: Choices;
  sourceHash: string;
  approval?: string;
  receipt?: Receipt;
}
