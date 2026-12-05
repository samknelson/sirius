import { definePolicy, registerPolicy, type PolicyContext } from '../index';
import type { AccessRule } from '../../accessPolicies';
import { alterHooks } from '../../alter';

export const workerListGrantHook = alterHooks.declare<
  { granted: boolean; reason?: string } | null,
  { readonly ctx: PolicyContext },
  { readonly requirements: readonly AccessRule[] }
>({
  id: 'worker.list-grant',
  description: 'Extend access to the retained worker directory',
  semantics: 'Grant-only extension after retained staff and read-only permissions. Preserve earlier grants. Missing sources add no authority.',
});

const policy = definePolicy({
  id: 'worker.list', description: 'View the worker list', scope: 'route',
  describeRequirements: () => [
    { anyPermission: ['staff', 'workers.view'] },
    ...alterHooks.implementations(workerListGrantHook).flatMap(implementation => implementation.metadata.requirements),
  ],
  async evaluate(ctx: PolicyContext) {
    if (await ctx.hasPermission('staff') || await ctx.hasPermission('workers.view')) {
      return { granted: true, reason: 'Worker directory permission granted' };
    }
    const additional = await alterHooks.run(workerListGrantHook, null, { ctx });
    return additional?.granted ? additional : { granted: false, reason: 'No access to the worker list' };
  },
});

registerPolicy(policy);
export default policy;
