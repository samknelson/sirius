/** Work months, not elapsed days: twelve FULL intervening months, then day 1. */
export function staleEmploymentMonth(year: number, month: number): { year: number; month: number; day: 1 } {
  const target = year * 12 + month - 1 + 13;
  return { year: Math.floor(target / 12), month: target % 12 + 1, day: 1 };
}

/** The process uses the site's boot-configured time zone. */
export function siteWorkMonth(now: Date): number {
  return now.getFullYear() * 12 + now.getMonth();
}

/** Shared across every month of a BAO employer's upload/correction posting. */
export function baoEmployerHoursLock(employerId: string): string {
  return `bao-employer-hours:${employerId}`;
}
