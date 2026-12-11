import { beforeAll, describe, expect, it } from "vitest";
import { alterHooks } from "@shared/alter";
import { register as registerSteward } from "../../server/startup";
registerSteward();
let stewardEnabled = false;
alterHooks.close({ isKnown: () => true, isEnabled: async () => stewardEnabled, isEnabledSync: () => stewardEnabled });
import type { PolicyContext } from "../../../../shared/access-policies";
import employerMine from "../../../../shared/access-policies/employer/mine";
import employerView from "../../../../shared/access-policies/employer/view";
import employerStewardView from "../../shared/access-policies/employer/steward-view";
import { employerTabTree } from "../../../../shared/tabRegistry";

interface ContextOptions {
  entityId?: string;
  permissions?: string[];
  enabledComponents?: string[];
  contact?: { id: string; email: string } | null;
  employerContactsByEmployer?: Record<string, Array<{ contactId: string }>>;
  worker?: { id: string; contactId: string } | null;
  workerHours?: Array<{ employerId: string }>;
  stewardAssignments?: Array<{ employerId: string }>;
}

function makeContext(opts: ContextOptions = {}): PolicyContext {
  stewardEnabled = Boolean(opts.enabledComponents?.includes("worker.steward"));
  const permissions = opts.permissions ?? [];
  const enabledComponents = opts.enabledComponents ?? [];
  const entityId = opts.entityId ?? "emp-1";

  const ctx: PolicyContext = {
    user: { id: "user-1", email: "contact@employer.test" },
    entityId,
    loadEntity: async () => null,
    hasPermission: async (permission) => permissions.includes(permission),
    hasAnyPermission: async (requested) => requested.some((p) => permissions.includes(p)),
    hasAllPermissions: async (requested) => requested.every((p) => permissions.includes(p)),
    checkPolicy: async (policyId, targetEntityId) => {
      if (policyId === "employer.mine") {
        const res = await employerMine.evaluate!({
          ...ctx,
          entityId: targetEntityId ?? entityId,
        });
        return res.granted;
      }
      return false;
    },
    isComponentEnabled: async (componentId) => enabledComponents.includes(componentId),
    getUserContact: async () => opts.contact ?? null,
    getUserWorker: async () => opts.worker ?? null,
    storage: {
      employerContacts: {
        listByEmployer: async (id: string) => opts.employerContactsByEmployer?.[id] ?? [],
      },
      workerHours: {
        getWorkerHours: async () => opts.workerHours ?? [],
      },
      workerStewardAssignments: {
        getAssignmentsByWorkerId: async () => opts.stewardAssignments ?? [],
      },
    },
  };

  return ctx;
}

describe("employer.mine access policy", () => {
  it("grants staff access", async () => {
    const res = await employerMine.evaluate!(makeContext({ permissions: ["staff"] }));
    expect(res).toEqual({ granted: true, reason: "Staff access" });
  });

  it("grants an employer contact who holds the employer permission and is linked to the employer", async () => {
    const res = await employerMine.evaluate!(
      makeContext({
        permissions: ["employer"],
        contact: { id: "contact-1", email: "contact@employer.test" },
        employerContactsByEmployer: { "emp-1": [{ contactId: "contact-1" }] },
      }),
    );
    expect(res).toEqual({ granted: true, reason: "Associated with this employer" });
  });

  it("denies a linked employer contact who is missing the employer permission with an actionable reason", async () => {
    const res = await employerMine.evaluate!(
      makeContext({
        permissions: [],
        contact: { id: "contact-1", email: "contact@employer.test" },
        employerContactsByEmployer: { "emp-1": [{ contactId: "contact-1" }] },
      }),
    );
    expect(res).toEqual({ granted: false, reason: "Missing 'employer' permission" });
  });

  it("denies a user with employer permission when no contact matches their account email", async () => {
    const res = await employerMine.evaluate!(
      makeContext({
        permissions: ["employer"],
        contact: null,
      }),
    );
    expect(res).toEqual({
      granted: false,
      reason: "No contact record found for your account email",
    });
  });

  it("denies a user with employer permission and contact when not linked to the requested employer", async () => {
    const res = await employerMine.evaluate!(
      makeContext({
        permissions: ["employer"],
        contact: { id: "contact-1", email: "contact@employer.test" },
        employerContactsByEmployer: { "emp-2": [{ contactId: "contact-1" }] },
      }),
    );
    expect(res).toEqual({
      granted: false,
      reason: "No employer contact assignment for this employer",
    });
  });
});

describe("employer.view access policy", () => {
  it("does not reference steward in its policy description", () => {
    expect(employerView.description?.toLowerCase()).not.toContain("steward");
    expect(employerView.description?.toLowerCase()).toContain("employer contact");
  });

  it("grants staff access", async () => {
    const res = await employerView.evaluate!(makeContext({ permissions: ["staff"] }));
    expect(res).toEqual({ granted: true, reason: "Staff access" });
  });

  it("grants an employer contact with the employer permission linked to the employer", async () => {
    const res = await employerView.evaluate!(
      makeContext({
        permissions: ["employer"],
        contact: { id: "contact-1", email: "contact@employer.test" },
        employerContactsByEmployer: { "emp-1": [{ contactId: "contact-1" }] },
      }),
    );
    expect(res).toEqual({ granted: true, reason: "Associated with this employer" });
  });

  it("grants a worker with employment history at the employer", async () => {
    const res = await employerView.evaluate!(
      makeContext({
        permissions: ["worker"],
        worker: { id: "worker-1", contactId: "contact-1" },
        workerHours: [{ employerId: "emp-1" }],
      }),
    );
    expect(res).toEqual({
      granted: true,
      reason: "Has employment history at this employer",
    });
  });

  it("grants a steward assigned to the employer when worker.steward component is enabled", async () => {
    const res = await employerView.evaluate!(
      makeContext({
        permissions: ["worker.steward"],
        enabledComponents: ["worker.steward"],
        worker: { id: "worker-1", contactId: "contact-1" },
        stewardAssignments: [{ employerId: "emp-1" }],
      }),
    );
    expect(res).toEqual({
      granted: true,
      reason: "Steward assigned to this employer",
    });
  });

  it("denies a steward assigned to the employer when worker.steward component is disabled", async () => {
    const res = await employerView.evaluate!(
      makeContext({
        permissions: ["worker.steward"],
        enabledComponents: [],
        worker: { id: "worker-1", contactId: "contact-1" },
        stewardAssignments: [{ employerId: "emp-1" }],
      }),
    );
    expect(res.granted).toBe(false);
    expect(res.reason).toBe("Missing 'employer' permission");
  });

  it("distinguishes missing employer permission, missing contact record, and missing employer link", async () => {
    const missingPerm = await employerView.evaluate!(
      makeContext({
        permissions: [],
        contact: { id: "contact-1", email: "contact@employer.test" },
        employerContactsByEmployer: { "emp-1": [{ contactId: "contact-1" }] },
      }),
    );
    expect(missingPerm).toEqual({
      granted: false,
      reason: "Missing 'employer' permission",
    });

    const missingContact = await employerView.evaluate!(
      makeContext({
        permissions: ["employer"],
        contact: null,
      }),
    );
    expect(missingContact).toEqual({
      granted: false,
      reason: "No contact record found for your account email",
    });

    const missingLink = await employerView.evaluate!(
      makeContext({
        permissions: ["employer"],
        contact: { id: "contact-1", email: "contact@employer.test" },
        employerContactsByEmployer: { "emp-2": [{ contactId: "contact-1" }] },
      }),
    );
    expect(missingLink).toEqual({
      granted: false,
      reason: "No employer contact assignment for this employer",
    });
  });
});

describe("employer.steward.view access policy", () => {
  it("gates the steward assignment branch on the worker.steward component", async () => {
    const baseOpts: ContextOptions = {
      permissions: ["worker.steward"],
      worker: { id: "worker-1", contactId: "contact-1" },
      stewardAssignments: [{ employerId: "emp-1" }],
    };

    const whenEnabled = await employerStewardView.evaluate!(
      makeContext({ ...baseOpts, enabledComponents: ["worker.steward"] }),
    );
    expect(whenEnabled).toEqual({
      granted: true,
      reason: "Steward assigned to this employer",
    });

    const whenDisabled = await employerStewardView.evaluate!(
      makeContext({ ...baseOpts, enabledComponents: [] }),
    );
    expect(whenDisabled.granted).toBe(false);
  });
});

describe("employer tab registry policy assignments", () => {
  it("uses employer.view for general employer tabs and keeps union/stewards on employer.steward.view", () => {
    const byId = new Map(employerTabTree.map((tab) => [tab.id, tab]));

    expect(byId.get("details")?.policyId).toBe("employer.view");
    expect(byId.get("workers")?.policyId).toBe("employer.view");
    expect(byId.get("contacts")?.policyId).toBe("employer.view");
    expect(byId.get("school-attributes")?.policyId).toBe("employer.view");
    expect(byId.get("wizards")?.policyId).toBe("employer.mine");

    const unionTab = byId.get("union");
    expect(unionTab?.policyId).toBe("employer.steward.view");
    expect(unionTab?.component).toBe("worker.steward");
    expect(unionTab?.children?.[0]?.policyId).toBe("employer.steward.view");
    expect(unionTab?.children?.[0]?.component).toBe("worker.steward");
  });
});
