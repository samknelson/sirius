/**
 * The migration runner applies only versions greater than the database's
 * stored version, so a reused core version is silently skipped on any
 * database already at that version. Check both core (`scripts/migrate/core`)
 * and component-owned historical core migrations (`components/<id>/scripts/migrate/core`).
 * Version 2 is a historical collision that every live database has long
 * passed; no new collision is allowed.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");
const CORE_DIR = join(ROOT, "scripts/migrate/core");
const COMPONENTS_DIR = join(ROOT, "components");
const LEGACY_DUPLICATE_VERSIONS = new Set([2]);

function collectCoreMigrationFiles(): Array<{ label: string; fullPath: string }> {
  const files: Array<{ label: string; fullPath: string }> = [];
  for (const file of readdirSync(CORE_DIR).filter((f) => f.endsWith(".ts"))) {
    files.push({ label: `scripts/migrate/core/${file}`, fullPath: join(CORE_DIR, file) });
  }
  if (existsSync(COMPONENTS_DIR)) {
    for (const component of readdirSync(COMPONENTS_DIR)) {
      const dir = join(COMPONENTS_DIR, component, "scripts/migrate/core");
      if (!existsSync(dir)) continue;
      for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
        files.push({
          label: `components/${component}/scripts/migrate/core/${file}`,
          fullPath: join(dir, file),
        });
      }
    }
  }
  return files;
}

describe("core migration versions", () => {
  it("are unique across core and component coreMigrations (apart from the known historical collision)", () => {
    const byVersion = new Map<number, string[]>();
    for (const { label, fullPath } of collectCoreMigrationFiles()) {
      const match = readFileSync(fullPath, "utf8").match(/^\s*version:\s*(\d+),/m);
      if (!match) continue;
      const version = Number(match[1]);
      byVersion.set(version, [...(byVersion.get(version) ?? []), label]);
    }
    const duplicates = [...byVersion.entries()]
      .filter(([version, files]) => files.length > 1 && !LEGACY_DUPLICATE_VERSIONS.has(version))
      .map(([version, files]) => `${version}: ${files.join(", ")}`);
    expect(duplicates).toEqual([]);
  });
});
