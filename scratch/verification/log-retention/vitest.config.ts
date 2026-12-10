import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@shared": path.resolve("shared"), "@": path.resolve("client/src") } },
  test: { include: ["scratch/verification/log-retention/fixture.test.ts"], testTimeout: 30000 },
});
