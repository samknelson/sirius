import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

// Retained, explicitly invoked one-time verification; not part of the default suite.
export default defineConfig({
  resolve: { alias: { "@shared": resolve("shared") } },
  test: { include: ["scratch/reviews/debug-dispatch/verify.test.ts"], environment: "node" },
});
