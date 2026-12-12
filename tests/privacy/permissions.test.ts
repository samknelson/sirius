import { describe, expect, it } from "vitest";
import type { Request } from "express";
import { maskModePermissions } from "../../server/privacy/permissions";

describe("fresh presenter capability versus effective data actor", () => {
  const user = (id: string, active = true) => ({ id, isActive: active });
  it("keeps the original admin's toggle through masquerade without reading the target", async () => {
    const users = new Map([["admin", user("admin")], ["target", user("target")]]);
    const looked: string[] = [];
    const rights = maskModePermissions({
      getUser: async id => { looked.push(id); return users.get(id); },
      userHasPermission: async (id, key) => id === "admin" || (id === "target" && key === "staff"),
    });
    const session = { passport: { user: { dbUser: { id: "admin" } } }, masqueradeUserId: "target" };
    expect(await rights({} as Request, session)).toEqual({ canToggle: true });
    expect(looked).toEqual(["admin"]);
    users.set("admin", user("admin", false));
    expect(await rights({} as Request, session)).toEqual({ canToggle: false });
  });
  it("never borrows a target admin's toggle permission", async () => {
    const rights = maskModePermissions({
      getUser: async id => user(id),
      userHasPermission: async (id, key) => id === "target" || key === "staff",
    });
    expect(await rights({} as Request, {
      passport: { user: { dbUser: { id: "staff" } } }, masqueradeUserId: "target",
    })).toEqual({ canToggle: false });
  });
  it("does not swallow lookup failures into an OFF authority", async () => {
    const rights = maskModePermissions({
      getUser: async () => { throw new Error("unavailable"); },
      userHasPermission: async () => true,
    });
    await expect(rights({} as Request, { passport: { user: { dbUser: { id: "admin" } } } }))
      .rejects.toThrow("unavailable");
  });
});
