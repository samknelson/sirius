import { Shield } from "lucide-react";
import UserRoleSettings from "@/components/admin/UserRoleSettings";
import UserRolesLayout from "@/components/layouts/UserRolesLayout";
import ConfigurationLayout from "@/components/layouts/ConfigurationLayout";

export default function ProviderUserRoles({ legacyConfig = false }: { legacyConfig?: boolean }) {
  const settings = <UserRoleSettings
    subject="Provider User"
    subjectPlural="trust provider users"
    requiredVariable="trust_provider_user_roles_required"
    optionalVariable="trust_provider_user_roles_optional"
    icon={Shield}
    testIdPrefix="provider"
  />;
  return legacyConfig
    ? <ConfigurationLayout>{settings}</ConfigurationLayout>
    : <UserRolesLayout activeTab="provider-users">{settings}</UserRolesLayout>;
}
