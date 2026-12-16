import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ANONYMOUS_VIEWER,
  clearCatalogComponentSource,
  readCatalog,
  resetCatalogRegistry,
  setCatalogComponentSource,
  type CatalogViewer,
} from "@shared/catalog";
import {
  clearPolicies,
  definePolicy,
  getAllPolicies,
  registerPolicy,
} from "@shared/access-policies/index";
import "@shared/access-policies/loader";
import {
  ACCESS_POLICIES_CATALOG,
  formatAccessCondition,
  formatAccessRule,
  formatPolicyRequirements,
  policyToCatalogEntry,
  registerAccessPoliciesCatalog,
} from "../../server/modules/access-policies-catalog";

const LOADED_CORE_POLICIES = getAllPolicies();

const ADMIN_VIEWER: CatalogViewer = {
  authenticated: true,
  hasPermission: (permission) => permission === "admin",
};

const STAFF_VIEWER: CatalogViewer = {
  authenticated: true,
  hasPermission: (permission) => permission === "staff",
};

let enabledComponents: Record<string, boolean> = {};
let componentRevision = 0;

function wireComponents(enabled: Record<string, boolean>): void {
  enabledComponents = enabled;
  clearCatalogComponentSource();
  componentRevision += 1;
  const rev = componentRevision;
  setCatalogComponentSource({
    isEnabled: (id) => enabledComponents[id] ?? false,
    getRevision: () => rev,
  });
}

describe("access-policies catalog", () => {
  beforeEach(() => {
    clearPolicies();
    resetCatalogRegistry();
    wireComponents({ ledger: true, edls: true });
    registerAccessPoliciesCatalog();
  });

  afterEach(() => {
    clearPolicies();
    resetCatalogRegistry();
    clearCatalogComponentSource();
  });

  describe("requirement formatting", () => {
    it("formats single conditions across all supported fields", () => {
      expect(formatAccessCondition({ authenticated: true })).toBe("User must be authenticated");
      expect(formatAccessCondition({ permission: "staff" })).toBe("Requires permission: staff");
      expect(formatAccessCondition({ anyPermission: ["staff", "workers.view"] })).toBe(
        "Requires any of: staff, workers.view",
      );
      expect(formatAccessCondition({ allPermissions: ["staff", "ledger.edit"] })).toBe(
        "Requires all of: staff, ledger.edit",
      );
      expect(formatAccessCondition({ component: "ledger" })).toBe(
        'Component "ledger" must be enabled',
      );
      expect(formatAccessCondition({ policy: "worker.mine" })).toBe("Requires policy: worker.mine");
      expect(
        formatAccessCondition({
          attributes: [
            { path: "status", op: "eq", value: "active" },
            { path: "locked", op: "neq", value: true },
          ],
        }),
      ).toBe('Attributes: status = "active", locked != "true"');
      expect(formatAccessCondition({ attribute: "Owns this worker record" })).toBe(
        "Owns this worker record",
      );
      expect(
        formatAccessCondition({ authenticated: true, permission: "staff", component: "ledger" }),
      ).toBe(
        'User must be authenticated AND Requires permission: staff AND Component "ledger" must be enabled',
      );
      expect(formatAccessCondition({})).toBe("No specific requirements");
    });

    it("formats any and all rule compositions", () => {
      expect(
        formatAccessRule({
          any: [{ permission: "staff" }, { policy: "worker.mine" }],
        }),
      ).toBe("Must meet ANY of: Requires permission: staff OR Requires policy: worker.mine");

      expect(
        formatAccessRule({
          all: [{ component: "ledger" }, { permission: "ledger.view" }],
        }),
      ).toBe(
        'Must meet ALL of: Component "ledger" must be enabled AND Requires permission: ledger.view',
      );
    });

    it("prefers describeRequirements over rules and falls back cleanly for custom evaluate", () => {
      const withDescribe = definePolicy({
        id: "p.describe",
        scope: "route",
        rules: [{ permission: "ignored" }],
        describeRequirements: () => [{ permission: "described" }],
      });
      expect(formatPolicyRequirements(withDescribe)).toEqual(["Requires permission: described"]);

      const withCustomEvaluateOnly = definePolicy({
        id: "p.custom",
        scope: "entity",
        entityType: "employer",
        evaluate: async () => ({ granted: true }),
      });
      expect(formatPolicyRequirements(withCustomEvaluateOnly)).toEqual(["Custom evaluation"]);

      const empty = definePolicy({
        id: "p.empty",
        scope: "route",
      });
      expect(formatPolicyRequirements(empty)).toEqual([]);
    });
  });

  describe("projection, sorting, component filtering, and admin gating", () => {
    beforeEach(() => {
      registerPolicy(
        definePolicy({
          id: "worker.view",
          description: "View worker details",
          scope: "entity",
          entityType: "worker",
          describeRequirements: () => [{ permission: "staff" }, { policy: "worker.mine" }],
        }),
      );
      registerPolicy(
        definePolicy({
          id: "admin",
          description: "Requires admin permission",
          scope: "route",
          rules: [{ permission: "admin" }],
        }),
      );
      registerPolicy(
        definePolicy({
          id: "employer.ledger.pay.own",
          description: "Pay for an assigned employer",
          scope: "entity",
          entityType: "employer",
          component: "ledger",
          noAdminBypass: true,
          evaluate: async () => ({ granted: false }),
        }),
      );
      registerPolicy(
        definePolicy({
          id: "edls.sheet.edit",
          scope: "entity",
          entityType: "edls_sheet" as any,
          component: "edls",
          noAdminBypass: false,
          rules: [{ all: [{ component: "edls" }, { permission: "edls.edit" }] }],
        }),
      );
    });

    it("projects fields accurately and omits optional absent fields", () => {
      const routeEntry = policyToCatalogEntry(
        definePolicy({
          id: "simple",
          scope: "route",
          rules: [{ authenticated: true }],
        }),
      );
      expect(routeEntry).toEqual({
        id: "simple",
        name: "simple",
        detail: {
          scope: "route",
          requirements: ["User must be authenticated"],
        },
      });
      expect(routeEntry).not.toHaveProperty("description");
      expect(routeEntry).not.toHaveProperty("component");
      expect(routeEntry.detail).not.toHaveProperty("entityType");
      expect(routeEntry.detail).not.toHaveProperty("noAdminBypass");
    });

    it("sorts entries by policy ID and includes full detail for admins", () => {
      const result = readCatalog(ACCESS_POLICIES_CATALOG, ADMIN_VIEWER);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.catalog.label).toBe("Access Policies");
      expect(result.catalog.audience).toBe("gated");
      expect(result.catalog.entries.map((e) => e.id)).toEqual([
        "admin",
        "edls.sheet.edit",
        "employer.ledger.pay.own",
        "worker.view",
      ]);

      const ledgerEntry = result.catalog.entries.find((e) => e.id === "employer.ledger.pay.own");
      expect(ledgerEntry).toEqual({
        id: "employer.ledger.pay.own",
        name: "employer.ledger.pay.own",
        description: "Pay for an assigned employer",
        component: "ledger",
        detail: {
          scope: "entity",
          entityType: "employer",
          noAdminBypass: true,
          requirements: ["Custom evaluation"],
        },
      });

      const edlsEntry = result.catalog.entries.find((e) => e.id === "edls.sheet.edit");
      expect(edlsEntry?.detail).not.toHaveProperty("noAdminBypass");
      expect(edlsEntry?.component).toBe("edls");
    });

    it("omits policies owned by disabled components on read and restores them when re-enabled", () => {
      wireComponents({ ledger: false, edls: true });
      const withLedgerOff = readCatalog(ACCESS_POLICIES_CATALOG, ADMIN_VIEWER);
      expect(withLedgerOff.ok).toBe(true);
      if (!withLedgerOff.ok) return;
      expect(withLedgerOff.catalog.entries.map((e) => e.id)).toEqual([
        "admin",
        "edls.sheet.edit",
        "worker.view",
      ]);

      wireComponents({ ledger: true, edls: false });
      const withEdlsOff = readCatalog(ACCESS_POLICIES_CATALOG, ADMIN_VIEWER);
      expect(withEdlsOff.ok).toBe(true);
      if (!withEdlsOff.ok) return;
      expect(withEdlsOff.catalog.entries.map((e) => e.id)).toEqual([
        "admin",
        "employer.ledger.pay.own",
        "worker.view",
      ]);
    });

    it("gates access to admin viewers only", () => {
      const anon = readCatalog(ACCESS_POLICIES_CATALOG, ANONYMOUS_VIEWER);
      expect(anon).toMatchObject({ ok: false, reason: "denied" });

      const nonAdmin = readCatalog(ACCESS_POLICIES_CATALOG, STAFF_VIEWER);
      expect(nonAdmin).toMatchObject({ ok: false, reason: "denied" });

      const admin = readCatalog(ACCESS_POLICIES_CATALOG, ADMIN_VIEWER);
      expect(admin.ok).toBe(true);
    });
  });

  describe("registered core policies", () => {
    it("declares describeRequirements for every custom-evaluated policy without rules", () => {
      const customPolicies = LOADED_CORE_POLICIES.filter(
        (policy) => policy.evaluate && (!policy.rules || policy.rules.length === 0),
      );
      expect(customPolicies.length).toBeGreaterThan(0);

      for (const policy of customPolicies) {
        expect(policy.describeRequirements, `policy ${policy.id} is missing describeRequirements()`).toBeTypeOf("function");
        const entry = policyToCatalogEntry(policy);
        const requirements = (entry.detail?.requirements ?? []) as string[];
        expect(requirements.length, `policy ${policy.id} has empty requirements`).toBeGreaterThan(0);
        expect(requirements, `policy ${policy.id} fell back to Custom evaluation`).not.toContain("Custom evaluation");
      }
    });

    it("formats concrete requirements for ledger self-service policies", () => {
      const byId = new Map(LOADED_CORE_POLICIES.map((policy) => [policy.id, policy]));

      expect(formatPolicyRequirements(byId.get("employer.ledger.pay.own")!)).toEqual([
        "Must meet ALL of: Requires permission: employer.ledger.pay.own AND contact currently assigned to this employer",
      ]);
      expect(formatPolicyRequirements(byId.get("employer.ledger.methods.manage.own")!)).toEqual([
        "Must meet ALL of: Requires permission: employer.ledger.methods.manage.own AND contact currently assigned to this employer",
      ]);
      expect(formatPolicyRequirements(byId.get("worker.ledger.pay")!)).toEqual([
        "Must meet ALL of: Requires permission: worker.ledger.pay AND owns this worker record",
      ]);
      expect(formatPolicyRequirements(byId.get("worker.ledger.methods")!)).toEqual([
        "Must meet ALL of: Requires permission: worker.ledger.methods AND owns this worker record",
      ]);
    });
  });
});
