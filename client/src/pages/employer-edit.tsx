import { useState, useEffect } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Save, Building, Building2, Factory, Store, Warehouse, Home, Landmark, Hospital, CircleHelp } from "lucide-react";
import { EmployerLayout, useEmployerLayout } from "@/components/layouts/EmployerLayout";
import { EmployerType } from "@shared/schema";
import { useAuth } from "@/contexts/AuthContext";

interface Industry {
  id: string;
  name: string;
}

const iconMap: Record<string, React.ComponentType<{ className?: string; size?: number | string }>> = {
  Building,
  Building2,
  Factory,
  Store,
  Warehouse,
  Home,
  Landmark,
  Hospital,
  CircleHelp,
};

interface Company {
  id: string;
  name: string;
}

interface BusinessCalendarOption {
  id: string;
  name: string;
}

interface EmployerCompanyInfo {
  companyId: string | null;
  companyName: string | null;
}

function EmployerEditContent() {
  const { employer } = useEmployerLayout();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { hasComponent } = useAuth();

  const showCompany = hasComponent("employer.company");

  const [editName, setEditName] = useState(employer.name);
  const [editSiriusId, setEditSiriusId] = useState(employer.siriusId ?? "");
  const [editIsActive, setEditIsActive] = useState(employer.isActive);
  const [editTypeId, setEditTypeId] = useState<string | null>(employer.typeId || null);
  const [editIndustryId, setEditIndustryId] = useState<string | null>(employer.industryId || null);
  const [editCompanyId, setEditCompanyId] = useState<string | null>(null);
  const [companyInitialized, setCompanyInitialized] = useState(false);
  const [editBusinessCalendarId, setEditBusinessCalendarId] = useState<string | null>(employer.businessCalendarId || null);

  const { data: employerTypes = [] } = useQuery<EmployerType[]>({
    queryKey: ["/api/options/employer-type"],
  });

  const { data: industries = [] } = useQuery<Industry[]>({
    queryKey: ["/api/options/industry"],
  });

  const { data: companiesList = [] } = useQuery<Company[]>({
    queryKey: ["/api/companies"],
    enabled: showCompany,
  });

  const { data: businessCalendars = [] } = useQuery<BusinessCalendarOption[]>({
    queryKey: ["/api/business-calendars"],
  });

  const { data: employerCompanyData } = useQuery<EmployerCompanyInfo>({
    queryKey: ["/api/employers", employer.id, "company"],
    enabled: showCompany,
  });

  useEffect(() => {
    if (employerCompanyData && !companyInitialized) {
      setEditCompanyId(employerCompanyData.companyId);
      setCompanyInitialized(true);
    }
  }, [employerCompanyData, companyInitialized]);


  const updateEmployerMutation = useMutation({
    mutationFn: async (data: { name: string; isActive: boolean; typeId: string | null; industryId: string | null; siriusId: string | null; businessCalendarId: string | null; companyId?: string | null }) => {
      return await apiRequest("PUT", `/api/employers/${employer.id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/employers", employer.id] });
      queryClient.invalidateQueries({ queryKey: ["/api/employers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/employers", employer.id, "company"] });
      toast({
        title: "Success",
        description: "Employer updated successfully!",
      });
    },
    onError: (error: any) => {
      const message = getApiErrorMessage(error, "Failed to update employer. Please try again.");
      toast({
        title: "Error",
        description: message,
        variant: "destructive",
      });
    },
  });

  const handleSaveEdit = () => {
    if (editName.trim()) {
      const payload: { name: string; isActive: boolean; typeId: string | null; industryId: string | null; siriusId: string | null; businessCalendarId: string | null; companyId?: string | null } = {
        name: editName.trim(),
        isActive: editIsActive,
        typeId: editTypeId,
        industryId: editIndustryId,
        siriusId: editSiriusId.trim() === "" ? null : editSiriusId.trim(),
        businessCalendarId: editBusinessCalendarId,
      };
      if (showCompany) {
        payload.companyId = editCompanyId;
      }
      updateEmployerMutation.mutate(payload);
    }
  };

  return (
    <Card>
      <CardContent className="space-y-6">
        <div>
          <h3 className="text-lg font-semibold text-foreground mb-3">Edit Employer</h3>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-employer-name" className="text-sm font-medium text-foreground">
                Employer Name
              </Label>
              <Input
                id="edit-employer-name"
                type="text"
                placeholder="Enter employer name..."
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full"
                data-testid="input-edit-employer-name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-employer-sirius-id" className="text-sm font-medium text-foreground">
                Sirius ID
              </Label>
              <Input
                id="edit-employer-sirius-id"
                type="text"
                placeholder="Optional external ID (e.g. EMPLOYER-001)"
                value={editSiriusId}
                onChange={(e) => setEditSiriusId(e.target.value)}
                className="w-full"
                data-testid="input-edit-employer-sirius-id"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-employer-type" className="text-sm font-medium text-foreground">
                Employer Type
              </Label>
              <Select
                value={editTypeId || "__none__"}
                onValueChange={(value) => setEditTypeId(value === "__none__" ? null : value)}
              >
                <SelectTrigger className="w-full" data-testid="select-edit-employer-type">
                  <SelectValue placeholder="Select type (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" data-testid="select-item-edit-type-none">
                    <span className="text-muted-foreground">None</span>
                  </SelectItem>
                  {employerTypes.map((type) => {
                    const iconName = (type.data as any)?.icon;
                    const IconComponent = iconName ? iconMap[iconName] : Building;
                    return (
                      <SelectItem key={type.id} value={type.id} data-testid={`select-item-edit-type-${type.id}`}>
                        <div className="flex items-center gap-2">
                          <IconComponent className="text-muted-foreground" size={16} />
                          <span>{type.name}</span>
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-employer-industry" className="text-sm font-medium text-foreground">
                Industry
              </Label>
              <Select
                value={editIndustryId || "__none__"}
                onValueChange={(value) => setEditIndustryId(value === "__none__" ? null : value)}
              >
                <SelectTrigger className="w-full" data-testid="select-edit-employer-industry">
                  <SelectValue placeholder="Select industry (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" data-testid="select-item-edit-industry-none">
                    <span className="text-muted-foreground">None</span>
                  </SelectItem>
                  {industries.map((industry) => (
                    <SelectItem key={industry.id} value={industry.id} data-testid={`select-item-edit-industry-${industry.id}`}>
                      {industry.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-employer-business-calendar" className="text-sm font-medium text-foreground">
                Business Calendar
              </Label>
              <Select
                value={editBusinessCalendarId || "__none__"}
                onValueChange={(value) => setEditBusinessCalendarId(value === "__none__" ? null : value)}
              >
                <SelectTrigger className="w-full" data-testid="select-edit-employer-business-calendar">
                  <SelectValue placeholder="Select business calendar (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" data-testid="select-item-edit-business-calendar-none">
                    <span className="text-muted-foreground">None (use default)</span>
                  </SelectItem>
                  {businessCalendars.map((calendar) => (
                    <SelectItem key={calendar.id} value={calendar.id} data-testid={`select-item-edit-business-calendar-${calendar.id}`}>
                      {calendar.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {showCompany && (
              <div className="space-y-2">
                <Label htmlFor="edit-employer-company" className="text-sm font-medium text-foreground">
                  Company
                </Label>
                <Select
                  value={editCompanyId || "__none__"}
                  onValueChange={(value) => setEditCompanyId(value === "__none__" ? null : value)}
                >
                  <SelectTrigger className="w-full" data-testid="select-edit-employer-company">
                    <SelectValue placeholder="Select company (optional)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" data-testid="select-item-edit-company-none">
                      <span className="text-muted-foreground">None</span>
                    </SelectItem>
                    {companiesList.map((company) => (
                      <SelectItem key={company.id} value={company.id} data-testid={`select-item-edit-company-${company.id}`}>
                        {company.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex items-center space-x-2">
              <Checkbox
                id="edit-employer-active"
                checked={editIsActive}
                onCheckedChange={(checked) => setEditIsActive(checked === true)}
                data-testid="checkbox-edit-employer-active"
              />
              <Label
                htmlFor="edit-employer-active"
                className="text-sm font-medium text-foreground cursor-pointer"
              >
                Active
              </Label>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="pt-4 border-t border-border">
          <div className="flex items-center space-x-3">
            <Button
              onClick={handleSaveEdit}
              disabled={updateEmployerMutation.isPending || !editName.trim()}
              data-testid="button-save-employer"
            >
              <Save className="mr-2" size={16} />
              {updateEmployerMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
            <Link href="/employers">
              <Button variant="outline" data-testid="button-back-to-list">
                Back to List
              </Button>
            </Link>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function EmployerEdit() {
  return (
    <EmployerLayout activeTab="edit">
      <EmployerEditContent />
    </EmployerLayout>
  );
}
