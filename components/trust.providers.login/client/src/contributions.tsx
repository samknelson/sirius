import { lazy } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

const ProtectedRoute = lazy(() => import("@/components/auth/ProtectedRoute"));
const AuthenticatedLayout = lazy(() => import("@/components/layouts/AuthenticatedLayout"));
const ContactUser = lazy(() => import("./pages/trust-provider-contact-user"));
const ProviderUserRoles = lazy(() => import("./pages/provider-user-roles"));
const requiredComponents = ["trust.providers", "trust.providers.login"];

function ContactUserRoute() {
  return <ProtectedRoute policy="trust.provider.manage" componentAll={requiredComponents}>
    <AuthenticatedLayout><ContactUser /></AuthenticatedLayout>
  </ProtectedRoute>;
}

function ProviderUserRolesRoute() {
  return <ProtectedRoute permission="admin" componentAll={requiredComponents}>
    <AuthenticatedLayout><ProviderUserRoles /></AuthenticatedLayout>
  </ProtectedRoute>;
}

function LegacyProviderUserRolesRoute() {
  return <ProtectedRoute permission="admin" componentAll={requiredComponents}>
    <AuthenticatedLayout><ProviderUserRoles legacyConfig /></AuthenticatedLayout>
  </ProtectedRoute>;
}

export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/trust-provider-contacts/:id/user", layout: "bare", page: ContactUserRoute },
    { path: "/admin/users/roles/providers", layout: "bare", page: ProviderUserRolesRoute },
    { path: "/config/trust/providers/user-settings", layout: "bare", page: LegacyProviderUserRolesRoute },
  ],
};
