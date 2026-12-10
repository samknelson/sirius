import { createContext, useContext, ReactNode, useMemo } from "react";
import { Building } from "lucide-react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Company } from "@shared/schema/employer/company-schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ComponentSlot } from "@/lib/component-contributions";
import { RECORD_ACTIONS_SLOT, type RecordActionsProps } from "@/lib/record-actions";
import { useCompanyTabAccess } from "@/hooks/useTabAccess";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { RecordTitleBar } from "@/components/shared/RecordTitleBar";
import { EntityTabNavigation } from "@/components/shared/EntityTabNavigation";

const COMPANY_BACK_LINK = {
  href: "/companies",
  label: "Back to Companies",
  testId: "button-back-to-companies",
};

interface CompanyLayoutContextValue {
  company: Company;
  isLoading: boolean;
  isError: boolean;
}

const CompanyLayoutContext = createContext<CompanyLayoutContextValue | null>(null);

export function useCompanyLayout() {
  const context = useContext(CompanyLayoutContext);
  if (!context) {
    throw new Error("useCompanyLayout must be used within CompanyLayout");
  }
  return context;
}

interface CompanyLayoutProps {
  activeTab: string;
  children: ReactNode;
}

export function CompanyLayout({ activeTab, children }: CompanyLayoutProps) {
  const { id } = useParams<{ id: string }>();

  const { data: company, isLoading: companyLoading, error: companyError } = useQuery<Company>({
    queryKey: ["/api/companies", id],
    queryFn: async () => {
      const response = await fetch(`/api/companies/${id}`);
      if (!response.ok) {
        throw new Error("Company not found");
      }
      return response.json();
    },
  });

  const {
    tabs,
    getActiveRoot,
    isLoading: tabAccessLoading
  } = useCompanyTabAccess(id || '');

  const isLoading = companyLoading || tabAccessLoading;

  usePageTitle(company?.name);

  const mainTabs = tabs;

  const activeRoot = useMemo(() => {
    return getActiveRoot(activeTab);
  }, [activeTab, getActiveRoot]);

  const subTabs = activeRoot?.children;

  if (companyError) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-4">
              <Building className="text-muted-foreground" size={32} />
            </div>
            <h3 className="text-lg font-medium text-foreground mb-2">Company Not Found</h3>
            <p className="text-muted-foreground text-center">
              The company you're looking for doesn't exist or has been removed.
            </p>
            <Link href="/companies">
              <Button className="mt-4" data-testid="button-return-to-companies">
                Return to Companies
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading || !company) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Skeleton className="h-16 w-16 rounded-full mb-4" />
            <Skeleton className="h-6 w-48 mb-2" />
            <Skeleton className="h-4 w-64" />
          </CardContent>
        </Card>
      </div>
    );
  }

  const contextValue: CompanyLayoutContextValue = {
    company,
    isLoading: false,
    isError: false,
  };

  return (
    <CompanyLayoutContext.Provider value={contextValue}>
      <RecordTitleBar
        icon={<Building className="text-primary-foreground" size={16} />}
        title={company.name}
        titleTestId={`text-company-name-${company.id}`}
        badges={<ComponentSlot name="company.header.badges" props={{ companyId: company.id, entityName: company.name }} />}
        actions={<ComponentSlot name={RECORD_ACTIONS_SLOT} props={{ record: company, entityLabel: "Company" } satisfies RecordActionsProps} />}
        backLink={COMPANY_BACK_LINK}
        recordId={company.id}
      />

      <EntityTabNavigation
        tabs={mainTabs}
        activeTab={activeTab}
        activeRootId={activeRoot?.id}
        subTabs={subTabs}
        testIdPrefix="button-company-"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </div>
    </CompanyLayoutContext.Provider>
  );
}
