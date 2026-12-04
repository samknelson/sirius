import {
  createProcessesStorage,
  init_processes2 as init_processes
} from "./chunk-23KCD6S2.js";
import {
  getBootIdentity,
  init_boot_identity
} from "./chunk-I4TRMMGS.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";

// server/services/process-reporter.ts
init_boot_identity();
init_env_registry();
init_processes();
var ProcessReporter = class {
  constructor(identity, store) {
    this.identity = identity;
    this.store = store;
    this.stopped = false;
    this.started = false;
    this.pending = Promise.resolve();
    this.lastSuccess = null;
    this.writeFailed = false;
  }
  start() {
    if (this.started || this.stopped) return;
    this.started = true;
    this.tick();
  }
  tick() {
    if (this.stopped) return;
    this.pending = this.store.heartbeat(this.identity, () => !this.stopped).then((row) => {
      if (row) this.lastSuccess = row.updatedTs;
      this.writeFailed = false;
    }).catch(() => {
      this.writeFailed = true;
    }).finally(() => {
      if (!this.stopped) {
        this.timer = setTimeout(() => this.tick(), this.writeFailed ? 1e4 : 6e4);
        this.timer.unref();
      }
    });
  }
  stop() {
    if (this.stopping) return this.stopping;
    this.stopped = true;
    clearTimeout(this.timer);
    const endedTs = /* @__PURE__ */ new Date();
    const write = this.pending.then(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await this.store.end(this.identity, endedTs);
          return;
        } catch {
          this.writeFailed = true;
        }
      }
    });
    this.stopping = new Promise((resolve) => {
      const timer = setTimeout(resolve, 5e3);
      void write.finally(() => {
        clearTimeout(timer);
        resolve();
      });
    });
    return this.stopping;
  }
};
var reporter;
function startProcessReporter(roles) {
  if (reporter) return;
  const boot = getBootIdentity();
  reporter = new ProcessReporter({
    id: boot.bootId,
    startedTs: new Date(boot.startedAt),
    name: getEnvironmentVariable("PROCESS_NAME")?.trim() || null,
    roles: [...roles]
  }, createProcessesStorage());
  reporter.start();
}
function getLocalProcessReporter() {
  return reporter;
}
async function stopProcessReporter() {
  await reporter?.stop();
}

export {
  ProcessReporter,
  startProcessReporter,
  getLocalProcessReporter,
  stopProcessReporter
};
