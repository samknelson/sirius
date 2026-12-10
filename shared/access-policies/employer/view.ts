import { definePolicy, registerPolicy, type PolicyContext } from '../index';
import { diagnoseEmployerContactDenial } from './mine';
import { alterHooks } from "../../alter";

export const employerViewExtensionHook = alterHooks.declare<boolean, { context: PolicyContext }>({
  id: "employer.view.extend",
  description: "Extend employer read access after the core policy denies",
  semantics: "Read-only grant extension. Default denies. Errors propagate and refuse access. Component availability is checked before invocation.",
});

const policy = definePolicy({
  id: 'employer.view',
  description: 'View employer details (staff, associated employer contact, or worker with history at this employer)',
  scope: 'entity',
  entityType: 'employer',
  
  describeRequirements: () => [
    { permission: 'staff' },
    { policy: 'employer.mine' },
    { all: [{ permission: 'worker' }, { attribute: 'has employment history at employer' }] },
    { all: [{ component: 'worker.steward' }, { permission: 'worker.steward' }, { attribute: 'has active steward assignment at employer' }] },
  ],
  
  async evaluate(ctx: PolicyContext) {
    if (await ctx.hasPermission('staff')) {
      return { granted: true, reason: 'Staff access' };
    }
    
    if (await ctx.checkPolicy('employer.mine', ctx.entityId)) {
      return { granted: true, reason: 'Associated with this employer' };
    }
    
    if (await ctx.hasPermission('worker')) {
      const userWorker = await ctx.getUserWorker();
      if (userWorker) {
        const workerHours = await ctx.storage.workerHours?.getWorkerHours?.(userWorker.id);
        if (workerHours?.some((wh: any) => wh.employerId === ctx.entityId)) {
          return { granted: true, reason: 'Has employment history at this employer' };
        }
      }
    }

    if (await ctx.isComponentEnabled('worker.steward') && await ctx.hasPermission('worker.steward')) {
      const userWorker = await ctx.getUserWorker();
      if (userWorker) {
        const assignments = await ctx.storage.workerStewardAssignments?.getAssignmentsByWorkerId?.(userWorker.id);
        if (assignments?.some((a: any) => a.employerId === ctx.entityId)) {
          return { granted: true, reason: 'Steward assigned to this employer' };
        }
      }
    }
    
    const granted = await alterHooks.run(employerViewExtensionHook, false, { context: ctx });
    if (granted) return { granted: true, reason: "Component employer access" };
    return { granted: false, reason: await diagnoseEmployerContactDenial(ctx) };
  },
});

registerPolicy(policy);
export default policy;
