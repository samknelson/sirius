import { ActivityLogView } from "@/components/shared";
import { MonitorSiteLayout, useMonitorSite } from "../components/MonitorSiteLayout";

function Logs() {
  return <ActivityLogView hostEntityId={useMonitorSite().id} title="Activity Logs" />;
}

export default function MonitorSiteLogsPage() {
  return <MonitorSiteLayout activeTab="logs"><Logs /></MonitorSiteLayout>;
}
