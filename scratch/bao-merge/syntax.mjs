import { transformSync } from "esbuild";
import { readFileSync } from "fs";
import { execSync } from "child_process";
const files = new Set([...execSync("git diff --cached --name-only --diff-filter=AMR HEAD").toString().split("\n"), ...execSync("git diff --name-only").toString().split("\n")].filter(f => /\.(ts|tsx|mts)$/.test(f)));
let bad = 0;
for (const f of files) {
  let src; try { src = readFileSync(f, "utf8"); } catch { continue; }
  try { transformSync(src, { loader: f.endsWith("x") ? "tsx" : "ts", sourcefile: f }); }
  catch (e) { bad++; console.log(e.errors.slice(0,2).map(x => `${f}:${x.location?.line} ${x.text}`).join("\n")); }
}
console.log(files.size, "files,", bad, "with syntax errors");
