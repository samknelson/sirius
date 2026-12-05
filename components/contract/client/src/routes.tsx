import type { ReactNode } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import ConfigurationLayout from "@/components/layouts/ConfigurationLayout";
import List from "./pages/contracts/list";
import View from "./pages/contracts/view";
import Edit from "./pages/contracts/edit";
import Articles from "./pages/contracts/articles-overview";
import ArticlesOutline from "./pages/contracts/articles-outline";
import ArticlesEdit from "./pages/contracts/articles-edit";
import Outline from "./pages/contracts/outline";
import FullText from "./pages/contracts/full-text";
import Sections from "./pages/contracts/section-manage";
import Logs from "./pages/contracts/logs";

function RecordRoute({ tab, children }: { tab: string; children: ReactNode }) {
  return <ProtectedRoute tabId={tab} entityType="contract">
    <AuthenticatedLayout>{children}</AuthenticatedLayout>
  </ProtectedRoute>;
}

export function ListRoute() {
  return <ProtectedRoute permission="staff" component="contract">
    <AuthenticatedLayout><ConfigurationLayout><List /></ConfigurationLayout></AuthenticatedLayout>
  </ProtectedRoute>;
}
export function ViewRoute() { return <RecordRoute tab="details"><View /></RecordRoute>; }
export function EditRoute() { return <RecordRoute tab="edit"><Edit /></RecordRoute>; }
export function ArticlesRoute() { return <RecordRoute tab="articles-overview"><Articles /></RecordRoute>; }
export function ArticlesOutlineRoute() { return <RecordRoute tab="articles-outline"><ArticlesOutline /></RecordRoute>; }
export function ArticlesEditRoute() { return <RecordRoute tab="articles-edit"><ArticlesEdit /></RecordRoute>; }
export function OutlineRoute() { return <RecordRoute tab="outline"><Outline /></RecordRoute>; }
export function FullTextRoute() { return <RecordRoute tab="fulltext"><FullText /></RecordRoute>; }
export function SectionsRoute() { return <RecordRoute tab="articles"><Sections /></RecordRoute>; }
export function LogsRoute() { return <RecordRoute tab="logs"><Logs /></RecordRoute>; }
