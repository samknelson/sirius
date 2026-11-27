import type { ReactNode } from "react";
export default function EligibilityDescription({ rule, children }: {rule: {pluginKey: string; config: Record<string, unknown>}; children: ReactNode}) {
 return rule.pluginKey === "gbhet-legal" ? <>Requires nonzero hours {(rule.config.monthsOffset as number) || 4} months prior</> : <>{children}</>;
}
