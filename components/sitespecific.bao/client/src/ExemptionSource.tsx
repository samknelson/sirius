import type { ReactNode } from "react";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { baoExemptionSourceSchema } from "../../shared/exemption-source";

export default function ExemptionSource({ source, exemptionId, children }: {
  source: unknown; exemptionId: string; children: ReactNode;
}) {
  const { hasComponent } = useAuth();
  const parsed = baoExemptionSourceSchema.safeParse(source);
  if (!parsed.success) return <>{children}</>;
  const value = parsed.data;
  return <div className="flex flex-wrap items-center gap-2" data-testid={`source-exemption-${exemptionId}`}>
    <Badge variant="secondary">{value.kind === "bao_exemptions" ? "BAO Exemptions" : "Benefit Appeal"}</Badge>
    {value.kind === "bao_exemptions"
      ? hasComponent("trust.benefits.eligibility.exemptions") &&
        <Link href={`/wizards/bao-exemptions/${value.wizardId}`} className="text-sm underline underline-offset-4">View upload</Link>
      : <Link href={`/bao/cases/${value.caseId}`} className="text-sm underline underline-offset-4"
          data-testid={`link-exemption-source-case-${exemptionId}`}>View case</Link>}
  </div>;
}
