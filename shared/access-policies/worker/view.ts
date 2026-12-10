import { definePolicy, registerPolicy, type PolicyContext } from '../index';
import type { AccessRule } from '../../accessPolicies';
import { alterHooks } from '../../alter';

export const workerViewGrantHook = alterHooks.declare<
  { granted: boolean; reason?: string } | null,
  { readonly ctx: PolicyContext },
  { readonly requirements: readonly AccessRule[] }
>({
  id: 'worker.view-grant',
  description: 'Extend worker viewing after retained host grants',
  semantics: 'Grant-only extension. Preserve an earlier grant and the host staff, read-only and ownership checks. No source means no additional authority.',
});

const policy = definePolicy({
  id: 'worker.view',
  description: 'View worker details',
  scope: 'entity',
  entityType: 'worker',
  
  describeRequirements: () => [
    { permission: 'staff' },
    { permission: 'workers.view' },
    { policy: 'worker.mine' },
    ...alterHooks.implementations(workerViewGrantHook).flatMap(implementation => implementation.metadata.requirements),
  ],
  
  async evaluate(ctx: PolicyContext) {
    if (await ctx.hasPermission('staff')) {
      return { granted: true, reason: 'Staff access' };
    }

    if (await ctx.hasPermission('workers.view')) {
      return { granted: true, reason: 'Read-only worker access' };
    }
    
    if (await ctx.checkPolicy('worker.mine', ctx.entityId)) {
      return { granted: true, reason: 'Owns this worker record' };
    }
    
    const additional = await alterHooks.run(workerViewGrantHook, null, { ctx });
    if (additional?.granted) return additional;
    
    return { granted: false, reason: 'No access to this worker' };
  },
});

registerPolicy(policy);
export default policy;
