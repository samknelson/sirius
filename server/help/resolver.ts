import {
  isAudienceEligible,
  type HelpAudience,
  type HelpContext,
  type HelpPathMatchMode,
  type HelpResolutionCandidate,
  type LocalHelpSupplement,
  type ResolvedHelpGuide,
  type ResolvedPageHelp,
} from "@shared/help";
import { extractWizardIdFromPath, helpPatternMatches, patternSpecificity } from "./path-match";

export interface ResolvableSystemHelp {
  id: string;
  paths: string[];
  summary: string;
  details: string | null;
  source: "system";
  matchMode?: HelpPathMatchMode;
  audiences?: HelpAudience[];
  wizardTypes?: string[];
  wizardFallback?: boolean;
}

export interface ResolvePageHelpOptions {
  path: string;
  audience: HelpAudience;
  context?: HelpContext;
  systemEntries: readonly ResolvableSystemHelp[];
  localEntries?: readonly LocalHelpSupplement[];
  /**
   * When true (admin diagnostic preview), wizardFallback entries remain eligible
   * even when no concrete wizardType is specified, so admins can inspect fallback behavior.
   */
  previewMode?: boolean;
}

export interface ResolvePageHelpResult {
  resolved: ResolvedPageHelp;
  competing: HelpResolutionCandidate[];
}

interface ScoredCandidate {
  entry: ResolvableSystemHelp;
  matchedPattern: string;
  matchMode: HelpPathMatchMode;
  audiences: HelpAudience[];
  wizardTier: number; // 2 = explicit wizardTypes match, 1 = normal page entry, 0 = wizardFallback
  patternScore: number;
  audienceTier: number; // 2 = exact audience match, 1 = general fallback
}

function compareScore(a: ScoredCandidate, b: ScoredCandidate): number {
  if (a.wizardTier !== b.wizardTier) return a.wizardTier - b.wizardTier;
  if (a.patternScore !== b.patternScore) return a.patternScore - b.patternScore;
  return a.audienceTier - b.audienceTier;
}

function toResolvedGuide(entry: ResolvableSystemHelp): ResolvedHelpGuide {
  return {
    id: entry.id,
    paths: entry.paths,
    summary: entry.summary,
    details: entry.details,
    source: "system",
    audiences: entry.audiences && entry.audiences.length > 0 ? [...entry.audiences] : ["general"],
    ...(entry.wizardTypes ? { wizardTypes: [...entry.wizardTypes] } : {}),
    ...(entry.wizardFallback ? { wizardFallback: true } : {}),
  };
}

/**
 * Deterministically resolve at most one page guide for the given path,
 * verified effective audience, and authorized context, while preserving
 * matching local organization procedures as same-dialog supplements.
 *
 * If two or more built-in entries tie at the highest priority tuple,
 * ownership is flagged as `ambiguous: true` rather than silently picking
 * the first or alphabetically sorted entry.
 */
export function resolvePageHelp(options: ResolvePageHelpOptions): ResolvePageHelpResult {
  const { path, audience, context, systemEntries, localEntries = [], previewMode = false } = options;
  const wizardType = context?.wizardType ?? null;
  const wizardAccessDenied = Boolean(context?.wizardAccessDenied);

  const competing: HelpResolutionCandidate[] = [];
  const eligible: ScoredCandidate[] = [];

  for (const entry of systemEntries) {
    const matchMode: HelpPathMatchMode = entry.matchMode ?? "like";
    const matchingPatterns = entry.paths.filter((pattern) =>
      helpPatternMatches(pattern, path, matchMode),
    );
    if (matchingPatterns.length === 0) continue;

    // Pick this entry's most specific matching pattern
    let bestPattern = matchingPatterns[0];
    let bestScore = patternSpecificity(bestPattern, matchMode);
    for (let i = 1; i < matchingPatterns.length; i++) {
      const score = patternSpecificity(matchingPatterns[i], matchMode);
      if (score > bestScore) {
        bestScore = score;
        bestPattern = matchingPatterns[i];
      }
    }

    const audiences: HelpAudience[] =
      entry.audiences && entry.audiences.length > 0 ? [...entry.audiences] : ["general"];

    // 1. Check wizard context scoping (applies on wizard instance routes)
    const isWizardInstancePath = extractWizardIdFromPath(path) !== null;
    const hasWizardTypes = Array.isArray(entry.wizardTypes) && entry.wizardTypes.length > 0;
    if (hasWizardTypes && isWizardInstancePath) {
      if (!wizardType || !entry.wizardTypes!.includes(wizardType)) {
        competing.push({
          id: entry.id,
          summary: entry.summary,
          paths: entry.paths,
          matchedPattern: bestPattern,
          matchMode,
          audiences,
          wizardTypes: entry.wizardTypes,
          status: "outscoped_wizard",
          explanation: wizardType
            ? `Excluded: scoped to wizard type(s) ${entry.wizardTypes!.join(", ")}, not ${wizardType}.`
            : `Excluded: requires authorized wizard type (${entry.wizardTypes!.join(", ")}).`,
        });
        continue;
      }
    } else if (entry.wizardFallback) {
      if (wizardAccessDenied) {
        competing.push({
          id: entry.id,
          summary: entry.summary,
          paths: entry.paths,
          matchedPattern: bestPattern,
          matchMode,
          audiences,
          wizardFallback: true,
          status: "outscoped_wizard",
          explanation: "Excluded: wizard record is not authorized or does not exist.",
        });
        continue;
      }
      if (!wizardType && !previewMode) {
        competing.push({
          id: entry.id,
          summary: entry.summary,
          paths: entry.paths,
          matchedPattern: bestPattern,
          matchMode,
          audiences,
          wizardFallback: true,
          status: "outscoped_wizard",
          explanation: "Excluded: no authorized wizard context for fallback runner guide.",
        });
        continue;
      }
    }

    // 2. Check effective audience eligibility
    if (!isAudienceEligible(audiences, audience)) {
      competing.push({
        id: entry.id,
        summary: entry.summary,
        paths: entry.paths,
        matchedPattern: bestPattern,
        matchMode,
        audiences,
        ...(entry.wizardTypes ? { wizardTypes: entry.wizardTypes } : {}),
        ...(entry.wizardFallback ? { wizardFallback: true } : {}),
        status: "outscoped_audience",
        explanation: `Excluded: targets ${audiences.join(", ")} audience, not ${audience}.`,
      });
      continue;
    }

    const wizardTier = hasWizardTypes && isWizardInstancePath ? 2 : entry.wizardFallback ? 0 : 1;
    const audienceTier = audience !== "general" && audiences.includes(audience) ? 2 : 1;

    eligible.push({
      entry,
      matchedPattern: bestPattern,
      matchMode,
      audiences,
      wizardTier,
      patternScore: bestScore,
      audienceTier,
    });
  }

  let guide: ResolvedHelpGuide | null = null;
  let ambiguous = false;
  let reason = "No built-in or local help matches this page.";
  let localSupplements: LocalHelpSupplement[] = [...localEntries];

  if (eligible.length > 0) {
    eligible.sort((a, b) => compareScore(b, a));
    const top = eligible[0];
    const tied = eligible.filter((c) => compareScore(c, top) === 0);

    if (tied.length > 1) {
      ambiguous = true;
      reason = `Ambiguous ownership: ${tied.map((t) => t.entry.id).join(", ")} tied for ${path} (${audience}).`;
      for (const c of eligible) {
        const isTied = compareScore(c, top) === 0;
        competing.push({
          id: c.entry.id,
          summary: c.entry.summary,
          paths: c.entry.paths,
          matchedPattern: c.matchedPattern,
          matchMode: c.matchMode,
          audiences: c.audiences,
          ...(c.entry.wizardTypes ? { wizardTypes: c.entry.wizardTypes } : {}),
          ...(c.entry.wizardFallback ? { wizardFallback: true } : {}),
          status: isTied ? "ambiguous_tie" : "lower_priority",
          explanation: isTied
            ? `Ambiguous tie with ${tied.filter((t) => t.entry.id !== c.entry.id).map((t) => t.entry.id).join(", ")}.`
            : `Not selected: lower priority than tied top candidates.`,
        });
      }
    } else {
      guide = toResolvedGuide(top.entry);
      const whyParts: string[] = [];
      if (top.wizardTier === 2) {
        whyParts.push(`wizard type ${wizardType}`);
      } else if (top.wizardTier === 0) {
        whyParts.push("explicit wizard fallback");
      }
      whyParts.push(
        top.matchedPattern.includes("%")
          ? `${top.matchMode} pattern ${top.matchedPattern}`
          : `exact path ${top.matchedPattern}`,
      );
      whyParts.push(top.audienceTier === 2 ? `exact ${audience} audience` : "general audience");
      reason = `Selected ${top.entry.id} (${whyParts.join(", ")}).`;

      for (const c of eligible) {
        if (c === top) {
          competing.push({
            id: c.entry.id,
            summary: c.entry.summary,
            paths: c.entry.paths,
            matchedPattern: c.matchedPattern,
            matchMode: c.matchMode,
            audiences: c.audiences,
            ...(c.entry.wizardTypes ? { wizardTypes: c.entry.wizardTypes } : {}),
            ...(c.entry.wizardFallback ? { wizardFallback: true } : {}),
            status: "selected",
            explanation: reason,
          });
        } else {
          const isFallbackUnused = c.wizardTier === 0 && top.wizardTier > 0;
          competing.push({
            id: c.entry.id,
            summary: c.entry.summary,
            paths: c.entry.paths,
            matchedPattern: c.matchedPattern,
            matchMode: c.matchMode,
            audiences: c.audiences,
            ...(c.entry.wizardTypes ? { wizardTypes: c.entry.wizardTypes } : {}),
            ...(c.entry.wizardFallback ? { wizardFallback: true } : {}),
            status: isFallbackUnused ? "fallback_unused" : "lower_priority",
            explanation: isFallbackUnused
              ? `Not selected: explicit fallback superseded by wizard-specific guide ${top.entry.id}.`
              : c.patternScore < top.patternScore
                ? `Not selected: superseded by more specific pattern ${top.matchedPattern} (${top.entry.id}).`
                : `Not selected: superseded by ${top.entry.id} (${top.audienceTier > c.audienceTier ? `exact ${audience} audience` : "higher context specificity"}).`,
          });
        }
      }
    }
  } else if (localEntries.length > 0) {
    const [primaryLocal, ...restLocal] = localEntries;
    guide = {
      id: primaryLocal.id,
      paths: primaryLocal.paths,
      summary: primaryLocal.summary,
      details: primaryLocal.details,
      source: "config",
      audiences: ["general"],
    };
    localSupplements = restLocal;
    reason =
      restLocal.length > 0
        ? `Selected local organization guide ${primaryLocal.id} with ${restLocal.length} additional local procedure(s) in dialog.`
        : `Selected local organization guide ${primaryLocal.id}.`;
  }

  return {
    resolved: {
      audience,
      context: { wizardType },
      guide,
      localSupplements,
      ambiguous,
      reason,
    },
    competing,
  };
}
