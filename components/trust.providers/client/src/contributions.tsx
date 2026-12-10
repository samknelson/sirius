import { lazy, type ComponentType } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { componentTabRoute } from "../../../../client/src/lib/component-routes";

const ProtectedRoute = lazy(() => import("@/components/auth/ProtectedRoute"));
const AuthenticatedLayout = lazy(() => import("@/components/layouts/AuthenticatedLayout"));
const Providers = lazy(() => import("./pages/trust-providers"));
const Reports = lazy(() => import("@/pages/reports"));

function TrustReportsRoute() {
  return <ProtectedRoute permission="admin" component="trust.providers">
    <AuthenticatedLayout><Reports activeCategory="Trust" /></AuthenticatedLayout>
  </ProtectedRoute>;
}

function contactRoute(Page: ComponentType) {
  return function ProviderContactRoute() {
    return <ProtectedRoute policy="staff" component="trust.providers">
      <AuthenticatedLayout><Page /></AuthenticatedLayout>
    </ProtectedRoute>;
  };
}

function ProviderListRoute() {
  return <ProtectedRoute permission="staff" component="trust.providers">
    <AuthenticatedLayout><Providers /></AuthenticatedLayout>
  </ProtectedRoute>;
}

export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/reports/trust", layout: "bare", page: TrustReportsRoute },
    { path: "/trust/provider/:id/logs", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/trust-provider-logs")), "logs", "provider") },
    { path: "/trust/provider/:id/notes", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/trust-provider-notes")), "notes", "provider") },
    { path: "/trust/provider/:id/files", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/trust-provider-files")), "files", "provider") },
    { path: "/trust-provider-contacts/:id/providers", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-providers"))) },
    { path: "/trust-provider-contacts/:id/addresses", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-addresses"))) },
    { path: "/trust-provider-contacts/:id/phone-numbers", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-phone-numbers"))) },
    { path: "/trust-provider-contacts/:id/email", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-email"))) },
    { path: "/trust-provider-contacts/:id/name", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-name"))) },
    { path: "/trust-provider-contacts/:id/edit", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-edit"))) },
    { path: "/trust-provider-contacts/:id/comm/history", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-comm-history"))) },
    { path: "/trust-provider-contacts/:id/comm/send-sms", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-send-sms"))) },
    { path: "/trust-provider-contacts/:id/comm/send-email", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-send-email"))) },
    { path: "/trust-provider-contacts/:id/comm/send-postal", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-send-postal"))) },
    { path: "/trust-provider-contacts/:id/comm/send-inapp", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-send-inapp"))) },
    { path: "/trust-provider-contacts/:id", layout: "bare", page: contactRoute(lazy(() => import("./pages/trust-provider-contact-view"))) },
    { path: "/trust/provider/:id/contacts", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/trust-provider-contacts")), "contacts", "provider") },
    { path: "/trust/provider/:id/edit", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/trust-provider-edit")), "edit", "provider") },
    { path: "/trust/provider/:id", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/trust-provider-view")), "view", "provider") },
    { path: "/trust/providers", layout: "bare", page: ProviderListRoute },
  ],
  slots: [
    { slot: "ledger.participant.actions", component: "trust.providers",
      section: lazy(() => import("./components/ledger-actions").then(module => ({ default: module.ProviderParticipantAction }))) },
    { slot: "ledger.reference.actions", component: "trust.providers",
      section: lazy(() => import("./components/ledger-actions").then(module => ({ default: module.ProviderReferenceAction }))) },
  ],
};
