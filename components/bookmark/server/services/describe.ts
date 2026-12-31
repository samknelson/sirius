import { z } from "zod";
import { storage } from "../../../../server/storage";
import { alterHooks } from "../../../../shared/alter";
import { recordGoHref } from "../../../../shared/utils/record-go";
import { logger } from "../../../../server/logger";
import { describeBookmarksHook, type BookmarkDescriptions } from "../describe-hook";

const descriptions = z.record(z.object({ name: z.string().min(1) }));

/** Types whose names the bookmark storage resolves itself. */
const OWN_NAMES = new Set(["worker", "employer"]);

/**
 * A user's bookmarks, each with its display name and link. Every link goes
 * through Go, which knows each record's page and checks access when followed.
 */
export async function listDescribedBookmarks(userId: string) {
  const bookmarks = await storage.bookmarks.getEnrichedUserBookmarks(userId);
  const others = new Map<string, string[]>();
  for (const { entityType, entityId } of bookmarks) {
    if (OWN_NAMES.has(entityType)) continue;
    others.set(entityType, [...(others.get(entityType) ?? []), entityId]);
  }
  const described = new Map<string, BookmarkDescriptions>();
  for (const [entityType, entityIds] of others) {
    try {
      const answer = await alterHooks.run(describeBookmarksHook, {}, { entityType, entityIds, userId });
      described.set(entityType, descriptions.parse(answer) as BookmarkDescriptions);
    } catch (error) {
      // One failing contributor must not take the whole list down.
      logger.error("Could not describe bookmarks", {
        entityType, error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return bookmarks.map((bookmark) => {
    const extra = described.get(bookmark.entityType)?.[bookmark.entityId];
    return {
      ...bookmark,
      displayName: extra?.name ?? bookmark.displayName,
      href: recordGoHref(bookmark.entityId),
    };
  });
}
