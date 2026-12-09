import { definePolicy, registerPolicy, type PolicyContext } from '../index';

export async function diagnoseEmployerContactDenial(ctx: PolicyContext): Promise<string> {
  if (!(await ctx.hasPermission('employer'))) {
    return "Missing 'employer' permission";
  }

  const userContact = await ctx.getUserContact();
  if (!userContact) {
    return 'No contact record found for your account email';
  }

  return 'No employer contact assignment for this employer';
}

const policy = definePolicy({
  id: 'employer.mine',
  description: 'Access your associated employer',
  scope: 'entity',
  entityType: 'employer',
  
  describeRequirements: () => [
    { permission: 'staff' },
    { all: [{ permission: 'employer' }, { attribute: 'associated with employer' }] }
  ],
  
  async evaluate(ctx: PolicyContext) {
    if (await ctx.hasPermission('staff')) {
      return { granted: true, reason: 'Staff access' };
    }

    if (!(await ctx.hasPermission('employer'))) {
      return { granted: false, reason: "Missing 'employer' permission" };
    }

    const userContact = await ctx.getUserContact();
    if (!userContact) {
      return { granted: false, reason: 'No contact record found for your account email' };
    }

    const employerContacts = await ctx.storage.employerContacts?.listByEmployer?.(ctx.entityId);
    if (employerContacts?.some((ec: any) => ec.contactId === userContact.id)) {
      return { granted: true, reason: 'Associated with this employer' };
    }

    return { granted: false, reason: 'No employer contact assignment for this employer' };
  },
});

registerPolicy(policy);
export default policy;
