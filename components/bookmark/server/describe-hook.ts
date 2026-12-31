import { alterHooks } from "../../../shared/alter";

export type BookmarkDescriptions = Record<string, { name: string }>;

/**
 * Other components register by the id "bookmark.describe" (`registerByName`),
 * so they keep no import of this component. Changing the id or shapes breaks them.
 */
export const describeBookmarksHook = alterHooks.declare<
  BookmarkDescriptions,
  { readonly entityType: string; readonly entityIds: readonly string[]; readonly userId: string }
>({
  id: "bookmark.describe",
  description: "Name bookmarked records of other components",
  semantics: "Add { name } by entity ID for owned entity types, only for records the user may view. Links come from the Go resolver.",
});
