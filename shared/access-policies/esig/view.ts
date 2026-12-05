import { definePolicy, registerPolicy, type PolicyContext } from '../index';
import { associatedDocumentPolicy } from "../../document-access-policy";

const policy = definePolicy({
  id: 'esig.view',
  description: 'View electronic signatures',
  scope: 'entity',
  entityType: 'esig',
  
  describeRequirements: () => [
    { permission: 'staff' },
    { attribute: 'has view access to associated document' }
  ],
  
  async evaluate(ctx: PolicyContext) {
    if (await ctx.hasPermission('staff')) {
      return { granted: true, reason: 'Staff access' };
    }
    
    const esig = await ctx.loadEntity('esig', ctx.entityId!);
    if (!esig) {
      return { granted: false, reason: 'Esig not found' };
    }
    
    const docType = (esig as any).docType;
    const docId = (esig as any).docId;
    
    const targetPolicy = associatedDocumentPolicy(docType, "view", "signature");
    if (targetPolicy && docId) {
      const hasAccess = await ctx.checkPolicy(targetPolicy, docId);
      if (hasAccess) {
        return { granted: true, reason: 'Has view access to associated document' };
      }
    }
    
    return { granted: false, reason: 'No access to this esig' };
  },
});

registerPolicy(policy);
export default policy;
