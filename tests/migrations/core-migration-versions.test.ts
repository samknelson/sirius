/**
 * The migration runner applies only versions greater than the database's
 * stored version, so a reused core version is silently skipped on any
 * database already at that version. Version 2 is a historical collision that
 * every live database has long passed; no new collision is allowed.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CORE_DIR = join(__dirname, "../../scripts/migrate/core");
const LEGACY_DUPLICATE_VERSIONS = new Set([2]);

describe("core migration versions", () => {
  it("are unique (apart from the known historical collision)", () => {
    const byVersion = new Map<number, string[]>();
    for (const file of readdirSync(CORE_DIR).filter((f) => f.endsWith(".ts"))) {
      const match = readFileSync(join(CORE_DIR, file), "utf8").match(/^\s*version:\s*(\d+),/m);
      if (!match) continue;
      const version = Number(match[1]);
      byVersion.set(version, [...(byVersion.get(version) ?? []), file]);
    }
    const duplicates = [...byVersion.entries()]
      .filter(([version, files]) => files.length > 1 && !LEGACY_DUPLICATE_VERSIONS.has(version))
      .map(([version, files]) => `${version}: ${files.join(", ")}`);
    expect(duplicates).toEqual([]);
  });
});
