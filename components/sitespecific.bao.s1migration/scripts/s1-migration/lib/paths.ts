import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Resolve owned source without changing the caller's working directory or data paths. */
export const migrationDirectory = fileURLToPath(new URL("../", import.meta.url));

export function migrationScriptPath(relativePath: string): string {
  return resolve(migrationDirectory, relativePath);
}
