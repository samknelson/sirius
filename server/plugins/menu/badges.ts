/**
 * Count badges on menu items. A menu item names a badge id; the owning
 * module registers the counter at startup. The count is computed per menu
 * request only for items the user can already see; a failing or missing
 * counter just shows no badge.
 */
type BadgeCounter = () => Promise<number>;

const counters = new Map<string, BadgeCounter>();

export function registerMenuBadge(id: string, counter: BadgeCounter): void {
  counters.set(id, counter);
}

export async function menuBadgeCount(id: string): Promise<number | undefined> {
  const counter = counters.get(id);
  if (!counter) return undefined;
  try {
    const n = await counter();
    return Number.isFinite(n) && n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}
