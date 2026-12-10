import { lazy, type ComponentType } from "react";
import { FileText } from "lucide-react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

const route = (name: string) => lazy(() => import("./routes").then(m => ({
  default: (m as Record<string, ComponentType>)[name],
})));

export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/contracts", layout: "bare", page: route("ListRoute") },
    { path: "/contract/:id/article/:articleId/edit", layout: "bare", page: route("SectionsRoute") },
    { path: "/contract/:id/articles/outline", layout: "bare", page: route("ArticlesOutlineRoute") },
    { path: "/contract/:id/articles/edit", layout: "bare", page: route("ArticlesEditRoute") },
    { path: "/contract/:id/articles", layout: "bare", page: route("ArticlesRoute") },
    { path: "/contract/:id/outline", layout: "bare", page: route("OutlineRoute") },
    { path: "/contract/:id/full-text", layout: "bare", page: route("FullTextRoute") },
    { path: "/contract/:id/logs", layout: "bare", page: route("LogsRoute") },
    { path: "/contract/:id/edit", layout: "bare", page: route("EditRoute") },
    { path: "/contract/:id", layout: "bare", page: route("ViewRoute") },
  ],
  navigation: [{
    section: "policies",
    item: { path: "/contracts", label: "Contracts", icon: FileText, testId: "nav-config-contracts", permission: "staff", requiresComponent: "contract" },
  }],
  navigationAliases: [{ prefix: "/contract/", ownerPath: "/contracts" }],
};
