import { definePolicy, registerPolicy } from '../../../../../../shared/access-policies/index';

const policy = definePolicy({
  id: 'monitor.site.list',
  description: 'List monitor sites',
  scope: 'route',
  component: 'monitor.client',
  rules: [{ anyPermission: ['admin', 'monitor.site.list'] }],
});

registerPolicy(policy);
export default policy;
