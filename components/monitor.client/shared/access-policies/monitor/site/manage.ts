import { definePolicy, registerPolicy } from '../../../../../../shared/access-policies/index';

const policy = definePolicy({
  id: 'monitor.site.manage',
  description: 'Create, edit and delete monitor sites',
  scope: 'route',
  component: 'monitor.client',
  rules: [{ anyPermission: ['admin', 'monitor.site.manage'] }],
});

registerPolicy(policy);
export default policy;
