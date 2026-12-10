import { definePolicy, registerPolicy, type PolicyContext } from '../../index';
import { alterHooks } from '../../../alter';
import { ledgerEaEntityAccessHook } from './entity-access';

async function evaluateLedgerEaAccess(ctx: PolicyContext): Promise<{ granted: boolean; reason: string }> {
  if (await ctx.hasPermission('staff')) {
    return { granted: true, reason: 'Staff access' };
  }
  
  if (!ctx.entityId) {
    return { granted: false, reason: 'No entity ID provided' };
  }

  const entityType = ctx.entityData?.entityType as string | undefined;
  const entityId = ctx.entityData?.entityId as string | undefined;
  
  if (!entityType || !entityId) {
    return { granted: false, reason: 'Entity type or ID not available' };
  }
  
  let policyId: string;
  switch (entityType) {
    case 'employer':
      policyId = 'employer.ledger';
      break;
    case 'worker':
      policyId = 'worker.ledger';
      break;
    default:
      return await alterHooks.run(ledgerEaEntityAccessHook, null, { ctx, entityType, entityId, intent: 'view' })
        ?? { granted: false, reason: `Unsupported entity type: ${entityType}` };
  }
  
  const granted = await ctx.checkPolicy(policyId, entityId);
  return { granted, reason: granted ? `Access via ${policyId}` : `Denied by ${policyId}` };
}

const policy = definePolicy({
  id: 'ledger.ea.view',
  description: 'View ledger entity accounts',
  scope: 'entity',
  component: 'ledger',
  
  describeRequirements: () => [
    { permission: 'staff' },
    { policy: 'employer.ledger', attribute: 'for employer entity accounts' },
    { policy: 'worker.ledger', attribute: 'for worker entity accounts' },
    ...alterHooks.implementations(ledgerEaEntityAccessHook).flatMap(implementation => implementation.metadata.requirements),
  ],
  
  evaluate: evaluateLedgerEaAccess,
});

registerPolicy(policy);
export default policy;
