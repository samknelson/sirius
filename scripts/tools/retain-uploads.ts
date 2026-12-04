/** Move completed platform uploads into the one retained working tree.
 * Does not stage/commit or display user content. Review privacy before git add.
 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const input = "attached_assets";
if (existsSync(input)) {
  if (!lstatSync(input).isDirectory()) throw new Error("Upload intake must be a real directory.");
  const batch = new Date().toISOString().replace(/[:.]/g, "-");
  const output = join("scratch", "uploads", batch);
  const entries: { file: string; bytes: number; sha256: string }[] = [];
  for (const name of readdirSync(input)) {
    // Old blanket rules must not follow inputs into retained storage.
    if (name === ".gitignore") throw new Error("Remove the obsolete upload blanket .gitignore after preserving its contents.");
    const source = join(input, name);
    const stat = lstatSync(source);
    if (!stat.isFile()) throw new Error("Upload intake may contain only ordinary files, not links/directories.");
    if (Date.now() - stat.mtimeMs < 2000) throw new Error("An upload may still be writing. Retry when complete.");
    const buffer = readFileSync(source);
    const current = lstatSync(source);
    if (stat.size !== current.size || stat.mtimeMs !== current.mtimeMs || stat.ino !== current.ino) {
      throw new Error("An upload changed while reading. Retry when complete.");
    }
    mkdirSync(output, { recursive: true });
    const target = join(output, name);
    if (existsSync(target)) throw new Error("Upload destination collision; no file was overwritten.");
    renameSync(source, target);
    entries.push({ file: name, bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex") });
  }
  if (entries.length) {
    writeFileSync(join(output, "intake-manifest.json"), JSON.stringify({ entries }, null, 2) + "\n", { flag: "wx" });
    console.log(`Moved ${entries.length} uploads into ${output}. Review secrets/private data, then stage the actual retained files.`);
  }
  rmdirSync(input); // Refuses to remove a new/concurrent upload.
} else {
  console.log("No pending chat-upload intake directory.");
}
