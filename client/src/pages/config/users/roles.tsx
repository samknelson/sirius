import { Briefcase, User } from 'lucide-react';
import RolesManagement from '@/components/admin/RolesManagement';
import UserRoleSettings from '@/components/admin/UserRoleSettings';

type RolesView = "roles" | "workers" | "employers";

export default function RolesPage({ view = "roles" }: { view?: RolesView }) {
  if (view === "workers") {
    return (
      <UserRoleSettings
        subject="Worker User"
        subjectPlural="worker users"
        requiredVariable="worker_user_roles_required"
        optionalVariable="worker_user_roles_optional"
        icon={User}
        testIdPrefix="worker"
      />
    );
  }

  if (view === "employers") {
    return (
      <UserRoleSettings
        subject="Employer User"
        subjectPlural="employer users"
        requiredVariable="employer_user_roles_required"
        optionalVariable="employer_user_roles_optional"
        icon={Briefcase}
        testIdPrefix="employer"
      />
    );
  }

  return <RolesManagement />;
}
