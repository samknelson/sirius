// Audit-only reporter. Not installed in the application's Vitest configuration.
import { appendFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

export default class Profile {
  hooks = new Map();
  emit(value) {
    appendFileSync(process.env.AUDIT_PROFILE, JSON.stringify(value) + "\n");
  }
  onHookStart(hook) {
    this.hooks.set(hook.entity.id + hook.name, performance.now());
  }
  onHookEnd(hook) {
    const key = hook.entity.id + hook.name;
    this.emit({
      kind: "hook", name: hook.name,
      file: hook.entity.module?.moduleId?.replace(process.cwd() + "/", ""),
      parentReceiptIntervalMs: performance.now() - this.hooks.get(key),
      caveat: "IPC delivery interval, not worker hook execution time; synchronous fixture commands can be batched",
    });
    this.hooks.delete(key);
  }
  onTestModuleEnd(mod) {
    const d = mod.diagnostic();
    this.emit({
      kind: "module", file: mod.moduleId.replace(process.cwd() + "/", ""),
      state: mod.state(), diagnostic: {
        environmentSetupDuration: d.environmentSetupDuration,
        prepareDuration: d.prepareDuration, collectDuration: d.collectDuration,
        setupDuration: d.setupDuration, duration: d.duration,
      },
      imports: Object.entries(d.importDurations ?? {})
        .sort((a, b) => b[1].totalTime - a[1].totalTime).slice(0, 8)
        .map(([file, duration]) => ({ file: file.replace(process.cwd() + "/", ""), ...duration })),
      tests: Array.from(mod.children.allTests()).map(test => ({
        name: test.fullName, state: test.result().state, diagnostic: test.diagnostic(),
      })),
    });
  }
}
