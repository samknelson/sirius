import { describe, expect, it } from "vitest";
import { isScanned } from "../../scripts/dev/check-env-registry";

describe("environment enforcement scope", () => {
  it.each(["server/example.ts", "shared/example.ts", "scripts/tools/example.mjs",
    "components/example/server/index.ts", "components/example/shared/schema.ts",
    "components/example/scripts/tools/check.ts"])("keeps production code in scope: %s", file => {
    expect(isScanned(file)).toBe(true);
  });
  it.each(["tests/example.test.ts", "client/src/example.tsx",
    "components/example/tests/example.test.ts", "components/example/client/src/example.tsx"])(
    "treats host and owned client/test trees consistently: %s", file => {
      expect(isScanned(file)).toBe(false);
    },
  );
});
