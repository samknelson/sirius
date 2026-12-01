export interface EdlsSettings {
  supervisor_role: string | null;
  employer: string | null;
  worker_id_type: string | null;
  unlock_reason_note_type: string | null;
}

export const DEFAULT_EDLS_SETTINGS: EdlsSettings = {
  supervisor_role: null,
  employer: null,
  worker_id_type: null,
  unlock_reason_note_type: null,
};

/** Old settings need no migration; an invalid configured requirement is not "off". */
export function parseEdlsSettings(value: unknown): EdlsSettings {
  if (value === null || value === undefined || value === "") return { ...DEFAULT_EDLS_SETTINGS };
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("EDLS settings must be an object.");
  }
  const settings = parsed as Record<string, unknown>;
  const noteType = settings.unlock_reason_note_type;
  if (noteType !== undefined && noteType !== null && typeof noteType !== "string") {
    throw new Error("The configured unlock reason note type is invalid. Please update EDLS Settings.");
  }
  return {
    supervisor_role: typeof settings.supervisor_role === "string" ? settings.supervisor_role : null,
    employer: typeof settings.employer === "string" ? settings.employer : null,
    worker_id_type: typeof settings.worker_id_type === "string" ? settings.worker_id_type : null,
    unlock_reason_note_type: typeof noteType === "string" ? noteType.trim() || null : null,
  };
}

export interface SheetUnlockReasonConfig {
  required: boolean;
  noteTypeId: string | null;
  error: string | null;
}
