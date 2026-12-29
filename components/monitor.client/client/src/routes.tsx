import type { ReactNode } from "react";
import { useParams } from "wouter";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import List from "./pages/list";
import View from "./pages/view";
import Edit from "./pages/edit";
import Logs from "./pages/logs";
import Polls from "./pages/polls";
import Incidents from "./pages/incidents";
import Subscriptions from "./pages/subscriptions";

function RecordRoute({ tab, children }: { tab: string; children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  return <ProtectedRoute tabId={tab} entityType="monitor_site" entityId={id}>
    <AuthenticatedLayout>{children}</AuthenticatedLayout>
  </ProtectedRoute>;
}

export function ListRoute() {
  return <ProtectedRoute policy="monitor.site.list" component="monitor.client">
    <AuthenticatedLayout><List /></AuthenticatedLayout>
  </ProtectedRoute>;
}
export function ViewRoute() { return <RecordRoute tab="details"><View /></RecordRoute>; }
export function EditRoute() { return <RecordRoute tab="edit"><Edit /></RecordRoute>; }
export function PollsRoute() { return <RecordRoute tab="polls"><Polls /></RecordRoute>; }
export function IncidentsRoute() { return <RecordRoute tab="incidents"><Incidents /></RecordRoute>; }
export function SubscriptionsRoute() { return <RecordRoute tab="subscriptions"><Subscriptions /></RecordRoute>; }
export function LogsRoute() { return <RecordRoute tab="logs"><Logs /></RecordRoute>; }
