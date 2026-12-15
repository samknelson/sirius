import type { Help } from "@shared/schema";
import { sanitizeHtml } from "@shared/utils/html";
import { likePatternMatches } from "../path-match";
import { alterHooks } from "@shared/alter";

/**
 * A "system" help entry ships as source code and is always present,
 * with no database row. IDs must be stable and prefixed with
 * `system:` so routes can recognize and protect them from mutation.
 * `paths` uses the same SQL-LIKE `%` wildcard semantics as DB entries.
 */
export interface SystemHelpEntry {
  id: `system:${string}`;
  paths: string[];
  summary: string;
  details?: string | null;
}

/** Shape returned to clients: a Help row plus a source discriminator. */
export type HelpWithSource = Help & { source: "system" | "config" };

export const systemHelpEntriesHook = alterHooks.declareSync<SystemHelpEntry[], Record<string, never>>({
  id: "system-help.entries",
  description: "Contribute built-in page guidance",
  semantics: "All readers use the same enabled-component entries, with unique stable IDs and the existing rich-document sanitizer. Local authored help is independent.",
});

const entries: SystemHelpEntry[] = [];

// Cache only sanitization, not the offered registry: component availability is
// re-evaluated on every read. Comparing raw text also handles an updated entry.
const sanitizedDetails = new WeakMap<SystemHelpEntry, { raw: string; clean: string }>();

function toHelp(entry: SystemHelpEntry): HelpWithSource {
  const rawDetails = entry.details;
  let details: string | null = null;
  if (typeof rawDetails === "string") {
    const cached = sanitizedDetails.get(entry);
    details = cached?.raw === rawDetails ? cached.clean : sanitizeHtml(rawDetails, "rich-document");
    if (cached?.raw !== rawDetails) sanitizedDetails.set(entry, { raw: rawDetails, clean: details });
  }
  return {
    id: entry.id,
    paths: entry.paths,
    summary: entry.summary,
    details,
    data: null,
    source: "system",
  };
}

function getRegistry(): Map<string, HelpWithSource> {
  const registry = new Map<string, HelpWithSource>();
  const contributedEntries = alterHooks.runSync(systemHelpEntriesHook, [...entries], {});
  for (const entry of contributedEntries) {
    if (!entry.id.startsWith("system:")) {
      throw new Error(`System help entry id must start with "system:": ${entry.id}`);
    }
    if (registry.has(entry.id)) {
      throw new Error(`Duplicate system help entry id: ${entry.id}`);
    }
    registry.set(entry.id, toHelp(entry));
  }
  return registry;
}

export function isSystemHelpId(id: string): boolean {
  return id.startsWith("system:");
}

export function getSystemHelp(id: string): HelpWithSource | undefined {
  return getRegistry().get(id);
}

export function getAllSystemHelps(): HelpWithSource[] {
  return [...getRegistry().values()].sort((a, b) => a.summary.localeCompare(b.summary));
}

export function findSystemHelpsForPath(path: string): HelpWithSource[] {
  return getAllSystemHelps().filter((help) =>
    help.paths.some((pattern) => likePatternMatches(pattern, path))
  );
}
