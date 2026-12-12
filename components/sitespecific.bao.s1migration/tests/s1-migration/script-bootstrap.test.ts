import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { FLEET } from "../../scripts/s1-migration/sync-config";

const execFileAsync = promisify(execFile);
const SCRIPTS_DIR = path.resolve(
  import.meta.dirname,
  "../../scripts/s1-migration",
);

async function runNodeTsx(args: string[], timeoutMs = 45_000) {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      ["--import", "tsx", ...args],
      {
        cwd: process.cwd(),
        env: { ...process.env },
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
      },
    );
    return { exitCode: 0, stdout, stderr };
  } catch (err: any) {
    return {
      exitCode: typeof err?.code === "number" ? err.code : 1,
      stdout: String(err?.stdout ?? ""),
      stderr: String(err?.stderr ?? err?.message ?? ""),
    };
  }
}

describe("S1 script bootstrap", () => {
  it(
    "imports every script in the daily sync fleet cleanly with --help (exit 0, no ReferenceError)",
    async () => {
      // Run in bounded parallel batches to keep wall time short without
      // saturating CPU during CI runs.
      const CONCURRENCY = 6;
      const results: Array<{
        id: string;
        script: string;
        exitCode: number;
        stdout: string;
        stderr: string;
      }> = [];

      for (let i = 0; i < FLEET.length; i += CONCURRENCY) {
        const batch = FLEET.slice(i, i + CONCURRENCY);
        const settled = await Promise.all(
          batch.map(async (step) => {
            const scriptPath = path.join(SCRIPTS_DIR, step.script);
            const res = await runNodeTsx([scriptPath, "--help"]);
            return { id: step.id, script: step.script, ...res };
          }),
        );
        results.push(...settled);
      }

      for (const r of results) {
        const combined = `${r.stdout}\n${r.stderr}`;
        expect(
          r.exitCode,
          `${r.script} exited ${r.exitCode}\nstderr:\n${r.stderr}`,
        ).toBe(0);
        expect(combined, `${r.script} threw ReferenceError`).not.toMatch(
          /ReferenceError/i,
        );
        expect(
          combined,
          `${r.script} left alter registration open`,
        ).not.toMatch(/Alter registration has not closed/i);
      }
    },
    180_000,
  );

  it(
    "allows storage.trust.wmb.createWorkerBenefit and deleteWorkerBenefit in a bootstrap-only process",
    async () => {
      const bootstrapPath = path.join(SCRIPTS_DIR, "lib/script-bootstrap.ts");
      const databasePath = path.resolve(process.cwd(), "server/storage/database.ts");
      const dbPath = path.resolve(process.cwd(), "server/storage/db.ts");
      const drainPath = path.resolve(
        process.cwd(),
        "server/storage/drain-storage-side-effects.ts",
      );

      const inlineScript = `
        import ${JSON.stringify(bootstrapPath)};
        import { sql } from "drizzle-orm";
        import { storage } from ${JSON.stringify(databasePath)};
        import { db, pool } from ${JSON.stringify(dbPath)};
        import { drainStorageSideEffects } from ${JSON.stringify(drainPath)};

        async function run() {
          const wRes = await db.execute(sql\`SELECT id FROM workers LIMIT 1\`);
          const eRes = await db.execute(sql\`SELECT id FROM employers LIMIT 1\`);
          const bRes = await db.execute(sql\`SELECT id FROM trust_benefits LIMIT 1\`);
          const workerId = wRes.rows[0]?.id;
          const employerId = eRes.rows[0]?.id;
          const benefitId = bRes.rows[0]?.id;
          if (!workerId || !employerId || !benefitId) {
            throw new Error("Missing prerequisite worker/employer/benefit rows in DB");
          }

          // Use a far-past year/month that cannot collide with real coverage.
          const year = 1901;
          const month = 1;
          const created = await storage.trust.wmb.createWorkerBenefit({
            workerId,
            employerId,
            benefitId,
            year,
            month,
          });
          if (!created?.id) throw new Error("createWorkerBenefit did not return an id");

          const deleted = await storage.trust.wmb.deleteWorkerBenefit(created.id);
          if (!deleted) throw new Error("deleteWorkerBenefit returned false");

          console.log(JSON.stringify({ ok: true, id: created.id, deleted }));
        }

        try {
          await run();
        } finally {
          await drainStorageSideEffects();
          await pool.end();
        }
      `;

      const res = await runNodeTsx(["-e", inlineScript], 60_000);
      expect(
        res.exitCode,
        `bootstrap WMB child exited ${res.exitCode}\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`,
      ).toBe(0);
      expect(res.stderr).not.toMatch(/Alter registration has not closed/i);
      expect(res.stderr).not.toMatch(/Component cache not initialized/i);
      expect(res.stdout).toContain('"ok":true');
    },
    90_000,
  );
});
