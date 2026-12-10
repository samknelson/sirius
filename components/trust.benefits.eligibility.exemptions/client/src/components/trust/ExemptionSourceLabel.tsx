import { Badge } from "@/components/ui/badge";
import { ComponentWrappers } from "@/lib/component-contributions";
import type { TrustBenefitEligibilityExemptionSource } from "@shared/schema";

/** Display metadata is projected by the source owner, never inferred from private data. */
export function exemptionSourceLabel(
  _source: TrustBenefitEligibilityExemptionSource,
  label?: string | null,
): string {
  return label || "System-created";
}

export function ExemptionSourceLabel(props: {
  source: TrustBenefitEligibilityExemptionSource | null;
  sourceLabel?: string | null;
  exemptionId: string;
}) {
  if (!props.source) return <span className="text-muted-foreground">—</span>;
  return <ComponentWrappers name="trust-exemption.source" props={props}>
    <Badge variant="secondary" data-testid={`source-exemption-${props.exemptionId}`}>
      {exemptionSourceLabel(props.source, props.sourceLabel)}
    </Badge>
  </ComponentWrappers>;
}
