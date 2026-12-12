import type { HelpPathMatchMode } from "@shared/help";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Evaluate a SQL LIKE-style pattern (with `%` wildcards) against a URL
 * path in pure TypeScript, mirroring the behavior of the SQL
 * `path LIKE pattern` check used by storage.helps.findMatchingForPath.
 *
 * Only `%` (match any sequence, including empty and `/`) is supported as a
 * wildcard; `_` is treated literally since page paths use it literally.
 * All regex metacharacters in the pattern are escaped.
 */
export function likePatternMatches(pattern: string, path: string): boolean {
  const regexSource =
    "^" +
    pattern
      .split("%")
      .map(escapeRegex)
      .join(".*") +
    "$";
  return new RegExp(regexSource).test(path);
}

/**
 * Segment-bounded pattern matching for built-in help entries.
 * Each `%` matches one or more non-slash characters (`[^/]+`), so a
 * parameterized pattern such as `/employers/%` matches `/employers/123`
 * without leaking onto `/employers/123/logs` or `/employers/123/wizards`.
 * `_` is treated literally.
 */
export function segmentPatternMatches(pattern: string, path: string): boolean {
  const regexSource =
    "^" +
    pattern
      .split("%")
      .map(escapeRegex)
      .join("[^/]+") +
    "$";
  return new RegExp(regexSource).test(path);
}

export function helpPatternMatches(
  pattern: string,
  path: string,
  mode: HelpPathMatchMode = "like",
): boolean {
  return mode === "segment"
    ? segmentPatternMatches(pattern, path)
    : likePatternMatches(pattern, path);
}

/**
 * Deterministic specificity score for a matched pattern.
 * - Exact literal paths (no `%`) outrank all wildcard patterns.
 * - Segment-bounded patterns outrank cross-segment LIKE patterns.
 * - Within a tier, more literal path segments and more literal characters rank higher.
 */
export function patternSpecificity(
  pattern: string,
  mode: HelpPathMatchMode = "like",
): number {
  if (!pattern.includes("%")) {
    return 300_000 + pattern.length;
  }
  const segments = pattern.split("/").filter(Boolean);
  const literalSegments = segments.filter((seg) => !seg.includes("%")).length;
  const literalChars = pattern.replace(/%/g, "").length;
  const base = mode === "segment" ? 200_000 : 100_000;
  return base + literalSegments * 1_000 + literalChars;
}

/**
 * Extract a wizard record ID from a browser wizard path, if present.
 * Matches `/wizards/:id`, `/wizards/:id/...`, and `/wizards/bao-exemptions/:id`.
 */
export function extractWizardIdFromPath(path: string): string | null {
  const clean = path.split("?")[0].split("#")[0];
  const match = /^\/wizards\/(?:bao-exemptions\/)?([^/]+)(?:\/.*)?$/.exec(clean);
  if (!match) return null;
  const candidate = match[1];
  if (!candidate || candidate === "bao-exemptions") return null;
  return candidate;
}
