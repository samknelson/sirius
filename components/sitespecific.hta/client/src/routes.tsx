import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import ConfigurationLayout from "@/components/layouts/ConfigurationLayout";
import HomeEmploymentStatusesPage from "./pages/config/hta-home-employment-statuses";

export default function HomeEmploymentStatusesRoute() {
  return (
    <ProtectedRoute policy="staff" component="sitespecific.hta">
      <AuthenticatedLayout>
        <ConfigurationLayout>
          <HomeEmploymentStatusesPage />
        </ConfigurationLayout>
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}
