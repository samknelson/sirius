import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@shared/schema";
import { getPolicy } from "../../../shared/access-policies";
import "../../../shared/access-policies/worker/mine";
import { checkAccess, clearAccessCache, initAccessControl } from "../../../server/services/access-policy-evaluator";
import "../server/startup";

vi.mock("../../../server/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const user = { id: "user-1", email: "worker@example.test", isActive: true } as User;

let permissions: string[];
let enabled: boolean;
let electionsByWorker: Record<string, Array<{ relationshipIds?: string[] }>>;
let relationsById: Record<string, { relationTypeName: string | null }>;
let activeCobraWorkers: Set<string>;

beforeEach(() => {
  permissions = [];
  enabled = true;
  electionsByWorker = {
    "own-worker": [{ relationshipIds: ["rel-dp"] }],
    "other-worker": [{ relationshipIds: ["rel-dp"] }],
    "no-dp-worker": [{ relationshipIds: ["rel-spouse"] }],
  };
  relationsById = {
    "rel-dp": { relationTypeName: "Domestic Partner" },
    "rel-spouse": { relationTypeName: "Spouse" },
  };
  activeCobraWorkers = new Set(["own-worker", "other-worker"]);

  clearAccessCache();
  initAccessControl(
    {
      getUserPermissions: async () => permissions,
      hasPermission: async (_user, permission) => permissions.includes(permission),
      getUser: async () => user,
    },
    {
      contacts: { getContactByEmail: async () => ({ id: "contact-1", email: user.email }) },
      workers: { getWorkerByContactId: async () => ({ id: "own-worker", contactId: "contact-1" }) },
      workerTrustElections: {
        listByWorker: async (workerId: string) => electionsByWorker[workerId] ?? [],
      },
      workerRelations: {
        listByIdsWithType: async (ids: string[]) =>
          ids.map((id) => relationsById[id]).filter(Boolean),
      },
      baoCobraCases: {
        hasActiveCaseForCoveredPerson: async (workerId: string) => activeCobraWorkers.has(workerId),
      },
    },
    async (component) => component !== "sitespecific.bao" || enabled,
  );
});

describe("BAO worker tab access-policy startup registration", () => {
  it("registers worker.cobra, worker.dp, and worker.dc through BAO startup", () => {
    expect(getPolicy("worker.cobra")).toBeDefined();
    expect(getPolicy("worker.dp")).toBeDefined();
    expect(getPolicy("worker.dc")).toBeDefined();
  });

  describe("worker.dp", () => {
    it("grants staff and the owning worker when a DP-covered election exists", async () => {
      permissions = ["staff"];
      expect(await checkAccess("worker.dp", user, "other-worker")).toEqual({
        granted: true,
        reason: "Staff access with DP-covered election",
      });

      permissions = ["worker"];
      expect(await checkAccess("worker.dp", user, "own-worker")).toEqual({
        granted: true,
        reason: "Own record with DP-covered election",
      });
    });

    it("denies workers without a DP election using the policy rule (not missing-policy)", async () => {
      permissions = ["staff"];
      const res = await checkAccess("worker.dp", user, "no-dp-worker");
      expect(res.granted).toBe(false);
      expect(res.reason).toBe("No domestic partner enrollment for this worker");
    });

    it("denies another worker's record and denies when BAO is disabled", async () => {
      permissions = ["worker"];
      expect((await checkAccess("worker.dp", user, "other-worker")).granted).toBe(false);

      permissions = ["staff"];
      enabled = false;
      clearAccessCache();
      expect((await checkAccess("worker.dp", user, "own-worker")).granted).toBe(false);
    });
  });

  describe("worker.cobra", () => {
    it("grants staff and the owning worker when an open COBRA case exists", async () => {
      permissions = ["staff"];
      expect(await checkAccess("worker.cobra", user, "other-worker")).toEqual({
        granted: true,
        reason: "Staff access with open COBRA case",
      });

      permissions = ["worker"];
      expect(await checkAccess("worker.cobra", user, "own-worker")).toEqual({
        granted: true,
        reason: "Own record with open COBRA case",
      });
    });

    it("denies workers without an open COBRA case using the policy rule (not missing-policy)", async () => {
      permissions = ["staff"];
      const res = await checkAccess("worker.cobra", user, "no-case-worker");
      expect(res.granted).toBe(false);
      expect(res.reason).toBe("No open COBRA case for this worker");
    });

    it("denies another worker's record and denies when BAO is disabled", async () => {
      permissions = ["worker"];
      expect((await checkAccess("worker.cobra", user, "other-worker")).granted).toBe(false);

      permissions = ["staff"];
      enabled = false;
      clearAccessCache();
      expect((await checkAccess("worker.cobra", user, "own-worker")).granted).toBe(false);
    });
  });

  describe("worker.dc", () => {
    it("grants staff on any worker and a worker on their own record", async () => {
      permissions = ["staff"];
      expect(await checkAccess("worker.dc", user, "other-worker")).toEqual({
        granted: true,
        reason: "Staff access",
      });

      permissions = ["worker"];
      expect(await checkAccess("worker.dc", user, "own-worker")).toEqual({
        granted: true,
        reason: "Own record",
      });
    });

    it("denies another worker, anonymous, unprivileged, and component-off access", async () => {
      permissions = ["worker"];
      expect((await checkAccess("worker.dc", user, "other-worker")).granted).toBe(false);

      permissions = [];
      expect((await checkAccess("worker.dc", user, "own-worker")).granted).toBe(false);
      expect((await checkAccess("worker.dc", null, "own-worker")).granted).toBe(false);

      permissions = ["staff"];
      enabled = false;
      clearAccessCache();
      expect((await checkAccess("worker.dc", user, "own-worker")).granted).toBe(false);
    });
  });
});
