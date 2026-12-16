import { CATALOG_CORE_COMPONENT, registerCatalog } from "@shared/catalog";
import type { CatalogDetail, CatalogEntry } from "@shared/catalog/types";
import {
  getAllPolicies,
  type AccessCondition,
  type AccessRule,
  type PolicyDefinition,
} from "@shared/access-policies/index";

export const ACCESS_POLICIES_CATALOG = "access-policies";

/**
 * Format a single access condition into a human-readable summary string.
 */
export function formatAccessCondition(condition: AccessCondition): string {
  const parts: string[] = [];

  if (condition.authenticated) {
    parts.push("User must be authenticated");
  }

  if (condition.permission) {
    parts.push(`Requires permission: ${condition.permission}`);
  }

  if (condition.anyPermission && condition.anyPermission.length > 0) {
    parts.push(`Requires any of: ${condition.anyPermission.join(", ")}`);
  }

  if (condition.allPermissions && condition.allPermissions.length > 0) {
    parts.push(`Requires all of: ${condition.allPermissions.join(", ")}`);
  }

  if (condition.component) {
    parts.push(`Component "${condition.component}" must be enabled`);
  }

  if (condition.policy) {
    parts.push(`Requires policy: ${condition.policy}`);
  }

  if (condition.attributes && condition.attributes.length > 0) {
    const attrTexts = condition.attributes.map((attr) => {
      const opText = attr.op === "eq" ? "=" : "!=";
      return `${attr.path} ${opText} "${attr.value}"`;
    });
    parts.push(`Attributes: ${attrTexts.join(", ")}`);
  }

  if (condition.attribute) {
    parts.push(condition.attribute);
  }

  if (parts.length === 0) {
    return "No specific requirements";
  }

  return parts.join(" AND ");
}

/**
 * Format an access rule (single condition or any/all composition) into a
 * human-readable summary string.
 */
export function formatAccessRule(rule: AccessRule): string {
  if ("any" in rule && Array.isArray(rule.any)) {
    const formatted = rule.any.map(formatAccessCondition);
    return `Must meet ANY of: ${formatted.join(" OR ")}`;
  }

  if ("all" in rule && Array.isArray(rule.all)) {
    const formatted = rule.all.map(formatAccessCondition);
    return `Must meet ALL of: ${formatted.join(" AND ")}`;
  }

  return formatAccessCondition(rule as AccessCondition);
}

/**
 * Derive human-readable requirement summaries for a policy definition.
 */
export function formatPolicyRequirements(policy: PolicyDefinition): string[] {
  const rawRules = policy.describeRequirements
    ? policy.describeRequirements()
    : (policy.rules ?? []);

  if (rawRules.length > 0) {
    return rawRules.map(formatAccessRule);
  }

  if (policy.evaluate) {
    return ["Custom evaluation"];
  }

  return [];
}

/**
 * Project a registered modular policy definition into a serializable catalog
 * entry. Component-owned policies carry their `component` id so the catalog
 * framework filters them automatically when that component is switched off.
 */
export function policyToCatalogEntry(policy: PolicyDefinition): CatalogEntry {
  const detail: CatalogDetail = {
    scope: policy.scope,
    ...(policy.entityType !== undefined ? { entityType: policy.entityType } : {}),
    ...(policy.noAdminBypass === true ? { noAdminBypass: true } : {}),
    requirements: formatPolicyRequirements(policy),
  };

  return {
    id: policy.id,
    name: policy.id,
    ...(policy.description ? { description: policy.description } : {}),
    component: policy.component || CATALOG_CORE_COMPONENT,
    detail,
  };
}

/**
 * Register the code-declared access policies as an admin-gated catalog.
 *
 * Entries derive on every read from the modular policy registry so component
 * toggles take effect immediately without a restart. Runtime policy evaluation
 * (`GET /api/access/policies/:policyId`) and tab checks (`POST /api/access/tabs`)
 * continue reading the executable policy registry directly.
 */
export function registerAccessPoliciesCatalog(): void {
  registerCatalog({
    id: ACCESS_POLICIES_CATALOG,
    label: "Access Policies",
    description:
      "Code-declared access control policies evaluated on routes and entities. " +
      "Unless noAdminBypass is true, users with the admin permission bypass evaluation.",
    audience: "gated",
    viewPermission: "admin",
    entries: () =>
      getAllPolicies()
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id))
        .map(policyToCatalogEntry),
  });
}
