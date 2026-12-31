/**
 * Screens that need a component, by path prefix. The client refuses the page
 * and the menu drops links to it. This hides screens; it does not guard APIs.
 */
const GATES: ReadonlyArray<readonly [prefix: string, component: string]> = [
  ["/workers", "worker"],
  ["/hours", "worker"],
  ["/config/workers", "worker"],
  ["/employers", "employer"],
  ["/employer-contacts", "employer"],
  ["/companies", "employer"],
  ["/config/employers", "employer"],
];

export function componentForPath(path: string): string | undefined {
  const pathname = path.split(/[?#]/)[0].toLowerCase();
  return GATES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1];
}
