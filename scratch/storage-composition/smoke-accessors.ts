/** Proves the accessors reach the composed, wrapped storage against the dev DB. */
import { storage } from "../../server/storage";
import { createUnifiedOptionsStorage } from "../../server/storage/unified-options";
import { createDispatchJobStorage } from "../../server/storage/dispatch/jobs";
import { createVariableStorage } from "../../server/storage/system/variables";
import { createWorkerDispatchDncStorage } from "../../components/dispatch.dnc/server/storage/dispatch/worker-dnc";

const MARK = Symbol.for("sirius.storage.loggingWrapped");

async function main() {
  const options = createUnifiedOptionsStorage();
  console.log("options wrapped:", MARK in (options as any), "types:", options.getAllTypes().length);
  console.log("worker-id-type rows:", (await options.list("worker-id-type")).length);

  const variables = createVariableStorage();
  console.log("variables wrapped:", MARK in (variables as any), "components var:", !!(await variables.getByName("components")));

  const jobs = createDispatchJobStorage();
  console.log("dispatchJobs wrapped:", MARK in (jobs as any), "is storage.dispatchJobs:", Object.keys(jobs).length === Object.keys(storage.dispatchJobs).length);

  const dnc = createWorkerDispatchDncStorage();
  console.log("dnc wrapped:", MARK in (dnc as any), "rows for a missing worker:", (await dnc.getByWorker("00000000-0000-0000-0000-000000000000")).length);
  process.exit(0);
}
main().catch(e => { console.error("FAILED:", e); process.exit(1); });
