import type { ComponentContributions } from "../../../shared/component-contributions";
import type { HierarchicalTab } from "../../../shared/tabRegistry";

declare module "../../../shared/tabRegistry" {
  interface TabEntityTypes { contract: true }
}

const tabs: HierarchicalTab[] = [
  { id: 'details', label: 'Details', hrefTemplate: '/contract/{id}', permission: 'staff', component: 'contract' },
  { id: 'edit', label: 'Edit', hrefTemplate: '/contract/{id}/edit', permission: 'staff', component: 'contract' },
  {
    id: 'articles', label: 'Articles', hrefTemplate: '/contract/{id}/articles', permission: 'staff', component: 'contract',
    children: [
      { id: 'articles-overview', label: 'Overview', hrefTemplate: '/contract/{id}/articles', permission: 'staff', component: 'contract' },
      { id: 'articles-outline', label: 'Outline', hrefTemplate: '/contract/{id}/articles/outline', permission: 'staff', component: 'contract' },
      { id: 'articles-edit', label: 'Edit', hrefTemplate: '/contract/{id}/articles/edit', permission: 'staff', component: 'contract' },
    ],
  },
  { id: 'outline', label: 'Outline', hrefTemplate: '/contract/{id}/outline', permission: 'staff', component: 'contract' },
  { id: 'fulltext', label: 'Full text', hrefTemplate: '/contract/{id}/full-text', permission: 'staff', component: 'contract' },
  { id: 'logs', label: 'Logs', hrefTemplate: '/contract/{id}/logs', permission: 'staff', component: 'contract' },
];

export const contributions: ComponentContributions = {
  tabs: tabs.map(tab => ({ entity: "contract", tab })),
};
