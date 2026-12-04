import type { ComponentContributions } from "../../../shared/component-contributions";
export const contributions: ComponentContributions = {tabs: [{entity: "worker", before: "notes", tab: { id: 'vdb-pension', label: 'VDB Pension', hrefTemplate: '/workers/{id}/vdb-pension', permission: 'staff', component: 'sitespecific.gbhet.pension' }}]};
