import { definePolicy, registerPolicy } from '../../../../../../shared/access-policies/index';

/** Incident messages are view-level information, so listing sites is not enough. */
const policy = definePolicy({
  id: 'monitor.incidents.view',
  description: 'View open incidents across monitor sites',
  scope: 'route',
  component: 'monitor.client',
  rules: [{ anyPermission: ['admin', 'monitor.site.view', 'monitor.site.manage'] }],
});

registerPolicy(policy);
export default policy;
