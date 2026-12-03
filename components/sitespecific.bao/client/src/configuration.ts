import { List, Clock, CalendarClock } from "lucide-react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

export const navigation: ComponentBrowserContributions["navigation"] = [
  { section: "employers", item: { path: "/config/sitespecific/bao/employer-rates", label: "BAO Employer Rates", icon: List, testId: "nav-config-bao-employer-rates", permission: "admin", requiresComponent: "sitespecific.bao" } },
  { section: "employers", item: { path: "/config/sitespecific/bao/rate-sources", label: "BAO Rate Sources", icon: List, testId: "nav-config-bao-rate-sources", permission: "admin", requiresComponent: "sitespecific.bao" } },
  { section: "employers", item: { path: "/config/sitespecific/bao/distance-cache", label: "BAO Distance Cache", icon: List, testId: "nav-config-bao-distance-cache", permission: "admin", requiresComponent: "sitespecific.bao" } },
  { section: "employers", item: { path: "/config/sitespecific/bao/cobra-rates", label: "BAO COBRA Rates", icon: List, testId: "nav-config-bao-cobra-rates", permission: "admin", requiresComponent: "sitespecific.bao" } },
  { section: "employers", item: { path: "/config/sitespecific/bao/dp-rates", label: "BAO DP Rates", icon: List, testId: "nav-config-bao-dp-rates", permission: "admin", requiresComponent: "sitespecific.bao" } },
  { section: "employers", item: { path: "/config/sitespecific/bao/premium-rates", label: "BAO Premium Rates", icon: List, testId: "nav-config-bao-premium-rates", permission: "admin", requiresComponent: "sitespecific.bao" } },
  { section: "employers", item: { path: "/config/sitespecific/bao/premium-files", label: "BAO Premium Files", icon: List, testId: "nav-config-bao-premium-files", permission: "staff", requiresComponent: "sitespecific.bao" } },
  { section: "employers", item: { path: "/config/sitespecific/bao/cobra-triggers", label: "BAO COBRA Triggers", icon: List, testId: "nav-config-bao-cobra-triggers", permission: "admin", requiresComponent: "sitespecific.bao" } },
  { section: "trust", item: { path: "/config/trust/sitespecific/bao/thresholds", label: "Member Status Thresholds", icon: Clock, testId: "nav-config-bao-thresholds", permission: "admin", requiresComponent: "sitespecific.bao" } },
  { section: "trust", item: { path: "/config/trust/open-enrollment-windows", label: "Open Enrollment Windows", icon: CalendarClock, testId: "nav-config-open-enrollment-windows", permission: "admin", requiresComponents: ["sitespecific.bao", "trust.elections"] } },
];
