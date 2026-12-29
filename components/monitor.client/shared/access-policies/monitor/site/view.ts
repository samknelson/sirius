import { definePolicy, registerPolicy } from '../../../../../../shared/access-policies/index';

const policy = definePolicy({
  id: 'monitor.site.view',
  description: 'View a monitor site',
  scope: 'route',
  component: 'monitor.client',
  rules: [{ anyPermission: ['admin', 'monitor.site.view'] }],
});

registerPolicy(policy);
export default policy;
