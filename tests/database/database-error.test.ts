import { describe, expect, it } from "vitest";
import { DrizzleQueryError, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pg-proxy";
import { getDatabaseError } from "@shared/utils/database-error";
import { isContactEmailConflict } from "@shared/utils/contact-email";
import { isUserEmailConflict } from "@shared/utils/user-email";

describe("database error inspection", () => {
  it("copies diagnostics from direct, frozen driver errors without changing them", () => {
    const driver = Object.freeze(Object.assign(new Error("duplicate key"), {
      code: "23505", constraint: "example_unique", detail: "Key exists.",
      schema: "public", table: "example", column: "name",
    }));
    const before = Object.getOwnPropertyDescriptors(driver);
    expect(getDatabaseError(driver)).toEqual({
      code: "23505", constraint: "example_unique", detail: "Key exists.",
      schema: "public", table: "example", column: "name", message: "duplicate key",
    });
    expect(getDatabaseError(driver)).not.toBe(driver);
    expect(Object.getOwnPropertyDescriptors(driver)).toEqual(before);
  });

  it("finds diagnostics through the installed Drizzle wrapper and other nested causes", () => {
    const driver = Object.assign(new Error("duplicate key"), { code: "23505", constraint: "name_unique" });
    const wrapped = new DrizzleQueryError("insert into example values ($1)", ["value"], driver);
    const originalMessage = wrapped.message;
    const outer = Object.freeze({ code: "EPIPE", constraint: "not_the_constraint", cause: wrapped });
    expect(getDatabaseError(outer)).toMatchObject({ code: "23505", constraint: "name_unique" });
    expect(wrapped.message).toBe(originalMessage);
    expect(wrapped.cause).toBe(driver);
    expect(wrapped).not.toHaveProperty("code");
  });

  it("handles a query failure produced by the installed ORM, not just constructed wrappers", async () => {
    const driver = Object.assign(new Error("foreign key"), { code: "23503", constraint: "example_parent_fk" });
    const db = drizzle(async () => { throw driver; });
    const failure = await db.execute(sql`select 1`).catch(error => error);
    expect(failure).toBeInstanceOf(DrizzleQueryError);
    expect(failure.cause).toBe(driver);
    expect(getDatabaseError(failure)).toMatchObject({ code: "23503", constraint: "example_parent_fk" });
  });

  it("uses the nearest database error and never combines fields from separate causes", () => {
    const child = { code: "23503", constraint: "child_fk", column: "child" };
    const parent = { code: "23505", constraint: 12, column: null, detail: {}, cause: child };
    expect(getDatabaseError(parent)).toEqual({ code: "23505" });
    expect(getDatabaseError({ constraint: "wrapper_unique", cause: child })).toEqual(child);
  });

  it.each([undefined, null, false, 23505, "23505", {}, new Error("ordinary error"),
    { code: 23505 }, { code: "2350" }, { code: "235050" }, { code: "23p01" },
    { code: "ENOENT" }, { code: "EPIPE" }, { code: "SQLITE_CONSTRAINT" },
    { code: "resource_missing" }])("ignores non-PostgreSQL failures: %j", error => {
    expect(getDatabaseError(error)).toBeUndefined();
  });

  it.each(["08006", "23505", "23P01", "25P03", "40P01", "42P01", "57014", "57P01",
    "F0000", "HV00A", "P0001", "XX000"])("recognizes SQLSTATE %s", code => {
    expect(getDatabaseError({ cause: { code } })).toEqual({ code });
  });

  it("terminates for self-referential and multi-node cycles, including email classifiers", () => {
    const first: { cause?: unknown } = {};
    const second = { cause: first };
    first.cause = second;
    expect(getDatabaseError(first)).toBeUndefined();
    expect(isUserEmailConflict(first)).toBe(false);
    expect(isContactEmailConflict(first)).toBe(false);
    first.cause = first;
    expect(getDatabaseError(first)).toBeUndefined();
  });

  it("supports deep chains and null-prototype driver objects", () => {
    const driver = Object.assign(Object.create(null), { code: "23505" });
    let error: unknown = driver;
    for (let i = 0; i < 30; i++) error = { cause: error };
    expect(getDatabaseError(error)).toEqual({ code: "23505" });
  });

  it("does not mask a failure when getters or proxies throw during inspection", () => {
    const driver = { code: "23505", get constraint() { throw new Error("getter"); } };
    expect(getDatabaseError(driver)).toEqual({ code: "23505" });
    expect(getDatabaseError({
      get code() { throw new Error("getter"); }, cause: driver,
    })).toEqual({ code: "23505" });
    expect(getDatabaseError(new Proxy({}, { get() { throw new Error("proxy"); } }))).toBeUndefined();
  });

  it.each([
    ["users_email_unique", true, false],
    ["users_email_normalized_unique", true, false],
    ["contacts_email_unique", false, true],
    ["contacts_email_normalized_unique", false, true],
    ["other_unique", false, false],
  ] as const)("preserves email conflict ownership for %s", (constraint, user, contact) => {
    const error = new DrizzleQueryError("insert", [], Object.assign(new Error("duplicate"), {
      code: "23505", constraint,
    }));
    expect(isUserEmailConflict(error)).toBe(user);
    expect(isContactEmailConflict(error)).toBe(contact);
    expect(isUserEmailConflict({ code: "23503", constraint })).toBe(false);
    expect(isContactEmailConflict({ code: "23503", constraint })).toBe(false);
  });
});
