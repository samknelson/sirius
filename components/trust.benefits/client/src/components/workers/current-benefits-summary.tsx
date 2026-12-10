import { Gift } from "lucide-react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import type { Employer } from "@shared/schema";
import type { TrustBenefit, TrustWmb } from "../../../../shared/schema/trust/benefits-schema";
import { Skeleton } from "@/components/ui/skeleton";

interface WorkerBenefit extends TrustWmb {
  benefit: TrustBenefit;
  employer: Employer;
}

export default function CurrentBenefitsSummary({ workerId }: { workerId: string }) {
  const { data: allBenefits = [], isLoading, error } = useQuery<WorkerBenefit[]>({
    queryKey: ["/api/workers", workerId, "benefits"],
    queryFn: async () => {
      const response = await fetch(`/api/workers/${workerId}/benefits`);
      if (!response.ok) throw new Error("Failed to fetch worker benefits");
      return response.json();
    },
  });
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const currentBenefits = allBenefits.filter(benefit => benefit.month === month && benefit.year === year);

  return <div className="pt-4 border-t border-border">
    <h3 className="text-lg font-semibold text-foreground mb-3 flex items-center gap-2">
      <Gift size={18} />Current Benefits
    </h3>
    {isLoading ? <div className="space-y-2">
      <Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" />
    </div> : error ? <p role="alert" className="text-sm text-destructive">
      Failed to fetch worker benefits
    </p> : currentBenefits.length === 0 ? (
      <p className="text-sm text-muted-foreground" data-testid="text-no-current-benefits">No current benefit records</p>
    ) : <div className="space-y-2">
      <p className="text-sm text-muted-foreground mb-3">
        Benefits received this month ({new Date(year, month - 1).toLocaleDateString("en-US", { month: "long", year: "numeric" })})
      </p>
      <div className="space-y-2">{currentBenefits.map(benefit => (
        <div key={benefit.id} className="flex items-center justify-between p-3 rounded-md bg-muted/30"
          data-testid={`current-benefit-${benefit.id}`}>
          <div className="flex items-center gap-3">
            <Gift size={16} className="text-muted-foreground" />
            {benefit.benefit ? <span className="font-medium text-foreground">{benefit.benefit.name}</span>
              : <span className="font-medium text-muted-foreground">Unknown Benefit</span>}
            <span className="text-sm text-muted-foreground">-</span>
            {benefit.employer ? <Link href={`/employers/${benefit.employer.id}`}>
              <span className="text-sm text-foreground hover:underline cursor-pointer">{benefit.employer.name}</span>
            </Link> : <span className="text-sm text-muted-foreground">Unknown Employer</span>}
          </div>
        </div>
      ))}</div>
    </div>}
  </div>;
}
