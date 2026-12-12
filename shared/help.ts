/**
 * Shared types and deterministic audience rules for contextual page help.
 */

export type HelpAudience = "admin" | "staff" | "employer" | "worker" | "general";

/**
 * Documented effective-user audience precedence.
 * The first matching tier wins; once selected, resolution uses only entries
 * targeting that audience or explicitly marked "general".
 */
export const HELP_AUDIENCE_PRECEDENCE: readonly HelpAudience[] = [
  "admin",
  "staff",
  "employer",
  "worker",
  "general",
] as const;

export type HelpPathMatchMode = "segment" | "like";

export const HELP_AUDIENCE_LABELS: Record<HelpAudience, string> = {
  admin: "Admin",
  staff: "Staff",
  employer: "Employer",
  worker: "Worker",
  general: "General",
};

/**
 * Derive a single verified audience from the effective user's permissions.
 * Follows the documented precedence: admin -> staff -> employer -> worker -> general.
 */
export function deriveHelpAudienceFromPermissions(
  permissions: Iterable<string>,
): HelpAudience {
  const perms = new Set(permissions);
  if (perms.has("admin")) return "admin";
  if (perms.has("staff")) return "staff";
  for (const p of perms) {
    if (p === "employer" || p.startsWith("employer.")) return "employer";
  }
  for (const p of perms) {
    if (p === "worker" || p.startsWith("worker.")) return "worker";
  }
  return "general";
}

/**
 * Returns true if an entry targeting `entryAudiences` (defaulting to ["general"])
 * may be shown to a user whose effective audience is `effectiveAudience`.
 *
 * Once an effective audience is selected, only that exact audience or explicitly
 * general guidance is eligible — never fallback across unrelated audiences.
 */
export function isAudienceEligible(
  entryAudiences: readonly HelpAudience[] | undefined,
  effectiveAudience: HelpAudience,
): boolean {
  const allowed =
    entryAudiences && entryAudiences.length > 0 ? entryAudiences : (["general"] as const);
  return allowed.includes(effectiveAudience) || allowed.includes("general");
}

export interface HelpContext {
  wizardType?: string | null;
  /** True when the path is a wizard route but the user is not authorized (or record not found). */
  wizardAccessDenied?: boolean;
}

export interface LocalHelpSupplement {
  id: string;
  paths: string[];
  summary: string;
  details: string | null;
  source: "config";
}

export interface ResolvedHelpGuide {
  id: string;
  paths: string[];
  summary: string;
  details: string | null;
  source: "system" | "config";
  audiences: HelpAudience[];
  wizardTypes?: string[];
  wizardFallback?: boolean;
}

export interface ResolvedPageHelp {
  audience: HelpAudience;
  context: {
    wizardType: string | null;
  };
  guide: ResolvedHelpGuide | null;
  localSupplements: LocalHelpSupplement[];
  ambiguous: boolean;
  reason: string;
}

export type HelpCandidateStatus =
  | "selected"
  | "ambiguous_tie"
  | "outscoped_audience"
  | "outscoped_wizard"
  | "lower_priority"
  | "fallback_unused";

export interface HelpResolutionCandidate {
  id: string;
  summary: string;
  paths: string[];
  matchedPattern: string;
  matchMode: HelpPathMatchMode;
  audiences: HelpAudience[];
  wizardTypes?: string[];
  wizardFallback?: boolean;
  status: HelpCandidateStatus;
  explanation: string;
}

export interface HelpResolutionPreview {
  path: string;
  audience: HelpAudience;
  wizardType: string | null;
  resolved: ResolvedPageHelp;
  competing: HelpResolutionCandidate[];
  localMatches: LocalHelpSupplement[];
  availableWizardTypes: string[];
}
