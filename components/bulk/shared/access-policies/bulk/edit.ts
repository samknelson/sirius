import { definePolicy, registerPolicy } from '../../../../../shared/access-policies/index';

const policy = definePolicy({
  id: 'bulk.edit',
  description: 'Access bulk messaging pages',
  scope: 'route',
  component: 'bulk',
  rules: [{ anyPermission: ['admin', 'staff.bulk'] }],
});

registerPolicy(policy);
export default policy;
