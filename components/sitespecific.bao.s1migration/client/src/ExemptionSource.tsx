import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { s1ExemptionSourceSchema } from "../../shared/exemption-source";

export default function ExemptionSource({ source, exemptionId, children }: {
  source: unknown; exemptionId: string; children: ReactNode;
}) {
  if (!s1ExemptionSourceSchema.safeParse(source).success) return <>{children}</>;
  return <Badge variant="secondary" data-testid={`source-exemption-${exemptionId}`}>S1 Appeal Election</Badge>;
}
