import express from "express";
import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: { id: "user-1", email: "contact@employer.test" } as { id: string; email: string } | null,
  permissions: new Set<string>(),
  contact: { id: "contact-1", email: "contact@employer.test" } as { id: string; email: string } | null,
  employerContactLinks: [{ employerId: "emp-1" }, { employerId: "emp-inactive" }],
  employersById: new Map<string, { id: string; name: string; isActive: boolean }>([
    ["emp-1", { id: "emp-1", name: "Acme Venue", isActive: true }],
    ["emp-inactive", { id: "emp-inactive", name: "Old Venue", isActive: false }],
  ]),
  listByContactId: vi.fn(),
}));

vi.mock("../../server/modules/masquerade", () => ({
  getEffectiveUser: vi.fn(async () => ({ dbUser: state.user })),
}));

vi.mock("../../server/storage", () => ({
  storage: {
    users: {
      userHasPermission: vi.fn(async (_userId: string, permissionKey: string) =>
        state.permissions.has(permissionKey),
      ),
    },
    contacts: {
      getContactByEmail: vi.fn(async () => state.contact),
    },
    employerContacts: {
      listByContactId: (...args: any[]) => state.listByContactId(...args),
    },
    employers: {
      getEmployer: vi.fn(async (id: string) => state.employersById.get(id) ?? null),
    },
  },
}));

vi.mock("../../server/modules/components", () => ({
  isComponentEnabled: vi.fn(async () => false),
}));

vi.mock("../../server/storage/unified-options", () => ({
  createUnifiedOptionsStorage: vi.fn(() => ({ list: vi.fn(async () => []) })),
}));

import { registerEmployerRoutes } from "../../server/modules/employers/employers";

describe("GET /api/my-employers", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const passThrough = (_req: any, _res: any, next: any) => next();
    registerEmployerRoutes(
      app,
      passThrough,
      () => passThrough,
      () => passThrough,
    );

    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    state.user = { id: "user-1", email: "contact@employer.test" };
    state.permissions = new Set();
    state.contact = { id: "contact-1", email: "contact@employer.test" };
    state.listByContactId.mockReset();
    state.listByContactId.mockResolvedValue(state.employerContactLinks);
  });

  it("returns [] for an authenticated contact lacking employer, staff, and admin permissions", async () => {
    const res = await fetch(`${baseUrl}/api/my-employers`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
    expect(state.listByContactId).not.toHaveBeenCalled();
  });

  it.each(["employer", "staff", "admin"])(
    "returns active linked employers when the user holds %s permission",
    async (perm) => {
      state.permissions = new Set([perm]);
      const res = await fetch(`${baseUrl}/api/my-employers`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([{ id: "emp-1", name: "Acme Venue" }]);
      expect(state.listByContactId).toHaveBeenCalledWith("contact-1");
    },
  );
});
