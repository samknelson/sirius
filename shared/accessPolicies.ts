/**
 * Access Policy Types
 *
 * Core types and cache-key helper for the modular access policy system
 * (policies live in shared/access-policies/).
 */

/**
 * Entity types that can have entity-level access policies
 */
export interface ComponentPolicyEntityTypes {}
export type PolicyEntityType = 'worker' | 'employer' | 'provider' | 'policy' | 'file' | 'contact' | 'esig' | 'dispatch' | 'facility' | 'comm' | keyof ComponentPolicyEntityTypes;

/**
 * Attribute predicate operator
 */
export type AttributeOperator = 'eq' | 'neq';

/**
 * Attribute predicate - checks a field value on the entity record
 */
export interface AttributePredicate {
  /** Path to the field on the entity record (e.g., "type", "status") */
  path: string;
  /** Comparison operator */
  op: AttributeOperator;
  /** Expected value */
  value: string | number | boolean;
}

/**
 * Access condition - a single requirement that can grant or deny access
 */
export interface AccessCondition {
  /** Require user to be authenticated */
  authenticated?: boolean;
  
  /** Required permission key */
  permission?: string;
  
  /** Any of these permissions (OR) */
  anyPermission?: string[];
  
  /** All of these permissions (AND) */
  allPermissions?: string[];
  
  /** Required component to be enabled */
  component?: string;
  
  /** 
   * Reference another policy that must also pass.
   * For entity-level policies, the same entityId is used.
   * This enables composite policies like "requires employer.dispatch permission AND employer.mine policy".
   */
  policy?: string;
  
  /**
   * Attribute predicates - check field values on the entity record.
   * All predicates must pass (AND). Requires entity loader to be registered for the entity type.
   */
  attributes?: AttributePredicate[];
  
  /**
   * Simple attribute description for custom policy requirements.
   * Used by describeRequirements() to explain non-permission-based checks
   * (e.g., "associated with employer", "owns this worker record").
   */
  attribute?: string;
}

/**
 * Access rule - can be a single condition, OR of conditions, or AND of conditions
 */
export type AccessRule = 
  | AccessCondition
  | { any: AccessCondition[] }  // OR - any condition grants access
  | { all: AccessCondition[] }; // AND - all conditions required

/**
 * Result of a policy evaluation
 */
export interface AccessResult {
  granted: boolean;
  reason?: string;
  evaluatedAt: number;
}

/**
 * Cache key format for entity-level checks: userId:policyId:entityId
 */
export function buildCacheKey(userId: string, policyId: string, entityId?: string): string {
  if (entityId) {
    return `${userId}:${policyId}:${entityId}`;
  }
  return `${userId}:${policyId}`;
}
