import { definePolicy, registerPolicy, type PolicyContext } from '../index';
import type { AccessRule } from '../../accessPolicies';
import { alterHooks } from '../../alter';

export const contactViewGrantHook = alterHooks.declare<
  { granted: boolean; reason?: string } | null,
  { readonly ctx: PolicyContext },
  { readonly requirements: readonly AccessRule[] }
>({
  id: 'contact.view-grant',
  description: 'Extend viewing for a component-owned contact association',
  semantics: 'Grant-only extension at the existing association boundary. Keep host staff, worker and employer grants. Never replace the named contact or infer an actor.',
});

const policy = definePolicy({
  id: 'contact.view',
  description: 'View contact details',
  scope: 'entity',
  entityType: 'contact',
  
  describeRequirements: () => [
    { permission: 'staff' },
    { all: [{ policy: 'worker.mine' }, { attribute: 'contact of worker' }] },
    ...alterHooks.implementations(contactViewGrantHook).flatMap(implementation => implementation.metadata.requirements),
    { all: [{ policy: 'employer.mine' }, { attribute: 'contact at employer' }] }
  ],
  
  async evaluate(ctx: PolicyContext) {
    if (await ctx.hasPermission('staff')) {
      return { granted: true, reason: 'Staff access' };
    }
    
    const contact = await ctx.loadEntity('contact', ctx.entityId!);
    if (!contact) {
      return { granted: false, reason: 'Contact not found' };
    }
    
    // Check if contact belongs to user's worker
    const userWorker = await ctx.getUserWorker();
    if (userWorker) {
      const worker = await ctx.storage.workers?.get?.(userWorker.id);
      if (worker?.contactId === ctx.entityId) {
        return { granted: true, reason: 'Contact belongs to owned worker' };
      }
    }
    
    const additional = await alterHooks.run(contactViewGrantHook, null, { ctx });
    if (additional?.granted) return additional;
    
    // Check if contact is at an employer the user is associated with
    const contactEmployerAssocs = await ctx.storage.employerContacts?.getByContactId?.(ctx.entityId);
    if (contactEmployerAssocs?.length > 0) {
      for (const ec of contactEmployerAssocs) {
        if (await ctx.checkPolicy('employer.mine', ec.employerId)) {
          return { granted: true, reason: 'Contact at associated employer' };
        }
      }
    }
    
    return { granted: false, reason: 'No access to this contact' };
  },
});

registerPolicy(policy);
export default policy;
