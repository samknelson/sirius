import type { ComponentContributions } from "../../../shared/component-contributions";
declare module "../../../shared/tabRegistry" {
  interface TabEntityTypes { bulk_message: true }
}
export const contributions: ComponentContributions = {
  tabs: [
    { id: 'details', label: 'Details', hrefTemplate: '/bulk/{id}', policyId: 'bulk.edit' },
    { id: 'edit', label: 'Edit', hrefTemplate: '/bulk/{id}/edit', policyId: 'bulk.edit' },
    { id: 'message', label: 'Message', hrefTemplate: '/bulk/{id}/message', policyId: 'bulk.edit' },
    {
      id: 'recipients', label: 'Recipients', hrefTemplate: '/bulk/{id}/recipients/list', policyId: 'bulk.edit',
      children: [
        { id: 'recipients-list', label: 'List', hrefTemplate: '/bulk/{id}/recipients/list', policyId: 'bulk.edit' },
        { id: 'recipients-add', label: 'Add', hrefTemplate: '/bulk/{id}/recipients/add', policyId: 'bulk.edit' },
      ],
    },
    { id: 'deliver', label: 'Deliver', hrefTemplate: '/bulk/{id}/deliver', policyId: 'bulk.edit' },
    { id: 'test', label: 'Test', hrefTemplate: '/bulk/{id}/test', policyId: 'bulk.edit' },
    { id: 'logs', label: 'Logs', hrefTemplate: '/bulk/{id}/logs', policyId: 'bulk.edit' },
  ].map(tab => ({ entity: "bulk_message", tab: { ...tab, component: "bulk" } })),
  menu: [{
    parent: "workers", node: {
      id: "bulk-messages", label: "Bulk Messages", icon: "Megaphone",
      href: "/bulk/list", active: { type: "prefix", value: "/bulk" },
      testId: "nav-bulk-messages", gate: { policy: "bulk.edit" },
    },
  }],
};
