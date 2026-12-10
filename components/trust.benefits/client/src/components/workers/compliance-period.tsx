import type { WorkerCommsDefinition } from "@shared/worker-comms-compliance";
import { formatYmdMonth } from "@shared/utils/date";
import { resolveBenefitPeriod, type ResolvedBenefitPeriod } from "../../../../shared/comms-compliance";

export default function BenefitCompliancePeriod({ definition, record, referenceMonth, variant = "details" }: {
  definition?: WorkerCommsDefinition | null;
  record?: { benefitPeriod?: ResolvedBenefitPeriod; benefitMonth?: string; referenceMonth?: string };
  referenceMonth?: string;
  variant?: "details" | "label" | "help" | "qualification";
}) {
  const month = referenceMonth ?? record?.referenceMonth ?? record?.benefitMonth;
  if (variant === "qualification") return <>Population eligibility uses the configured benefit-history period at month granularity; when benefits are selected, one selected benefit in any included month is enough. </>;
  let period = record?.benefitPeriod;
  if (!period && definition && month) {
    try { period = resolveBenefitPeriod(definition.population, month); }
    catch { /* The text below explicitly reports unavailable period evidence. */ }
  }
  if (variant === "label") {
    return <><span aria-hidden="true">·</span><span>Benefit history: {period?.label ?? "Period unavailable"}</span></>;
  }
  if (variant === "help") {
    return <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
      {definition?.population.benefitIds?.length
        ? "Any selected benefit in any included month matches; monthly coverage overlap is used."
        : "No benefit restriction."} Communication sent dates are separate.
    </p>;
  }
  return <>
    {record ? `Benefit history: ${period?.label ?? "period unavailable"}. Reference month: ${month ? formatYmdMonth(`${month}-01`) : "unavailable"}.` : "Benefit history is evaluated using the report’s reference month."}{" "}
    {definition?.population.benefitIds?.length ? "Any selected benefit overlapping any included month is enough to match." : "Benefits do not restrict this population."}{" "}
  </>;
}
