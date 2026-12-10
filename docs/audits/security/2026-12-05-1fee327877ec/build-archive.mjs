// Reproducible report rendering and manifest generation; no dependencies/network.
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const root = dirname(fileURLToPath(import.meta.url));
const escape = value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const markdown = readFileSync(join(root, "REPORT.md"), "utf8");
writeFileSync(join(root, "REPORT.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Retained security assessment</title><style>body{max-width:1000px;margin:40px auto;padding:0 24px;color:#18212b;background:#fff;font:16px/1.6 system-ui}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}h1{font-size:24px}a{color:#164ea6}@media print{body{margin:0}}</style><h1>Deep software security review</h1><p>Self-contained retained copy. No remote assets or scripts.</p><pre>${escape(markdown)}</pre></html>\n`);
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symlink refused: ${path}`);
    if (entry.isDirectory()) return walk(path);
    return entry.isFile() ? [path] : [];
  });
}
const files = walk(root).filter(path => !["manifest.json", "retention-verification.json"].includes(relative(root, path))).sort().map(path => ({
  path: relative(root, path),
  bytes: statSync(path).size,
  sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
}));
writeFileSync(join(root, "manifest.json"), JSON.stringify({
  version: 1,
  sourceRevision: "1fee327877ec22238945f018540f6d4ac02eb7b6",
  note: "Manifest and verification receipt are excluded from their own hash set to avoid cycles; both must still be committed ordinary files.",
  files,
}, null, 2) + "\n");
console.log(`Rendered HTML and hashed ${files.length} retained files.`);
