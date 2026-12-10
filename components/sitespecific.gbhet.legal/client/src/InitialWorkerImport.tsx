import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useLocation } from "wouter";
import {
  Upload,
  Building2,
  Check,
  AlertTriangle,
  Loader2,
  ExternalLink,
} from "lucide-react";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];


export default function InitialWorkerImport({ wizardId, step, employerId, childWizardId }: WizardStepComponentProps & {employerId: string; childWizardId?: string}) {
 const { toast } = useToast();
 const [, setLocation] = useLocation();
 const [selectedMonth, setSelectedMonth] = useState("");
 const [selectedYear, setSelectedYear] = useState("");
 const currentYear = new Date().getFullYear();
 const availableYears = Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);
  const { data: childWizard } = useQuery<any>({
    queryKey: [`/api/wizards/${childWizardId}`],
    enabled: !!childWizardId,
  });

  const createChildWizardMutation = useMutation({
    mutationFn: async () => {
      const month = parseInt(selectedMonth, 10);
      const year = parseInt(selectedYear, 10);
      if (!month || !year) {
        throw new Error("Please select a month and year");
      }
      const created: any = await apiRequest("POST", "/api/wizards", {
        type: "gbhet_legal_workers_monthly",
        status: "draft",
        entityId: employerId,
        data: {
          launchArguments: { year, month },
          mode: "create",
        },
      });
      await apiRequest(
        "POST",
        `/api/wizards/${wizardId}/dispatch/${step.id}/submit`,
        { input: { childWizardId: created.id } },
      );
      return created;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
      toast({
        title: "Worker Import Wizard Created",
        description: "You can now load workers for this employer",
      });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });


 return (        <div className="border rounded-lg p-4 space-y-4">
          <h3 className="font-medium">Initial Worker Import</h3>
          <p className="text-sm text-muted-foreground">
            Use the GBHET Legal Workers wizard to load an initial set of workers for
            this employer. This step is optional - you can skip it and load workers
            later.
          </p>

          {childWizardId ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Badge
                  variant={childWizard?.status === "completed" ? "default" : "secondary"}
                >
                  {childWizard?.status || "Loading..."}
                </Badge>
                <span className="text-sm">Worker Import Wizard</span>
              </div>
              <Button
                variant="outline"
                onClick={() => setLocation(`/wizards/${childWizardId}`)}
              >
                <ExternalLink size={16} className="mr-2" />
                {childWizard?.status === "completed"
                  ? "View Completed Import"
                  : "Continue Worker Import"}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-end gap-4">
                <div className="space-y-2">
                  <Label>Month</Label>
                  <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                    <SelectTrigger className="w-[160px]">
                      <SelectValue placeholder="Select month" />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_NAMES.map((name, i) => (
                        <SelectItem key={i + 1} value={String(i + 1)}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Year</Label>
                  <Select value={selectedYear} onValueChange={setSelectedYear}>
                    <SelectTrigger className="w-[120px]">
                      <SelectValue placeholder="Select year" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableYears.map((y) => (
                        <SelectItem key={y} value={String(y)}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button
                onClick={() => createChildWizardMutation.mutate()}
                disabled={
                  createChildWizardMutation.isPending ||
                  !selectedMonth ||
                  !selectedYear
                }
                variant="outline"
              >
                {createChildWizardMutation.isPending ? (
                  <>
                    <Loader2 size={16} className="mr-2 animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Upload size={16} className="mr-2" />
                    Launch Worker Import Wizard
                  </>
                )}
              </Button>
            </div>
          )}
        </div>);
}
