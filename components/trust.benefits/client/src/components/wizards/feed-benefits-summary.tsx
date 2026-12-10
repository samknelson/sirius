import { Badge } from "@/components/ui/badge";
export default function FeedBenefitsSummary({ results }: {
  results: { benefitsSummary?: { benefitId: string; benefitName: string; count: number }[] };
}) {
  if (!Array.isArray(results.benefitsSummary) || !results.benefitsSummary.length) return null;
  return <div className="space-y-2">
    <h3 className="text-sm font-medium">Benefits Created</h3>
    <div className="flex flex-wrap gap-2">{results.benefitsSummary.map(benefit =>
      <Badge key={benefit.benefitId} variant="secondary">{benefit.benefitName}: {benefit.count}</Badge>)}</div>
  </div>;
}
