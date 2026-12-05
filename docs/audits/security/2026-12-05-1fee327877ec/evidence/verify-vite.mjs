// Exercise Vite's real fs-denial layer without loading the app or its config
// plugins. Denial patterns are extracted from the maintained config; allow the
// full repository explicitly so a 403 cannot be attributed to a missing allow.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "vite";
const config = readFileSync("vite.config.ts", "utf8");
const match = config.match(/deny:\s*(\[[^\]]+\])/);
assert.ok(match);
const deny = JSON.parse(match[1]);
assert.ok(deny.includes("**/docs/audits/security/**"));
const server = await createServer({
  configFile: false,
  root: resolve("client"),
  cacheDir: resolve("scratch/.cache/security-review-delivery/vite"),
  optimizeDeps: { noDiscovery: true, include: [] },
  logLevel: "silent",
  server: { host: "127.0.0.1", port: 0, hmr: false, fs: { strict: true, allow: [process.cwd()], deny } },
});
try {
  await server.listen();
  const { port } = server.httpServer.address();
  const file = resolve("docs/audits/security/2026-12-05-1fee327877ec/probe.txt");
  const response = await fetch(`http://127.0.0.1:${port}/@fs/${file}`);
  assert.equal(response.status, 403);
  assert.equal((await response.text()).includes("synthetic preflight marker"), false);
  writeFileSync(new URL("./vite-boundary-results.json", import.meta.url), JSON.stringify({
    status: response.status, deniedActualAuditProbe: true,
    explicitRepositoryAllow: true, source: "vite.config.ts fs.deny",
    scope: "Isolated Vite middleware only; no application plugins, auth, DB or live app boot.",
  }, null, 2) + "\n");
  console.log("PASS: actual Vite fs-denial returned 403 for the retained audit probe.");
} finally { await server.close(); }
