import type { RegisterForm } from "@/lib/form-contributions";
import type { NoteRow } from "./NoteCard";

/** Props shared by the note's heading-badges, actions and footer slots. */
export interface NoteContributionProps {
  note: NoteRow;
  contextId: string;
  entityId: string;
  canManage: boolean;
}

export interface NoteFormContributionProps {
  record: NoteRow | null;
  contextId: string;
  entityId: string;
  /** prepareData receives the ordinary top-level note save fields. */
  register: RegisterForm;
}
