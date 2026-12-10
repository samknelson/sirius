import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ workers: [] as any[] }));
vi.mock("node:worker_threads", () => ({
  Worker: class extends EventEmitter {
    options: any;
    terminate = vi.fn(async () => 0);
    constructor(_source: string, options: any) { super(); this.options = options; state.workers.push(this); }
  },
}));
import { readSpreadsheetRows, SPREADSHEET_TIMEOUT_MS } from "../../server/services/files/spreadsheet-reader";

afterEach(() => { vi.useRealTimers(); state.workers.length = 0; });
describe("spreadsheet worker admission and cleanup", () => {
  it("rejects excess concurrent work, terminates on timeout, and frees capacity", async () => {
    vi.useFakeTimers();
    const first = readSpreadsheetRows(Buffer.from("id"), "text/csv");
    const second = readSpreadsheetRows(Buffer.from("id"), "text/csv");
    const firstCheck = expect(first).rejects.toThrow("timed out");
    const secondCheck = expect(second).rejects.toThrow("timed out");
    await expect(readSpreadsheetRows(Buffer.from("id"), "text/csv")).rejects.toThrow("busy");
    expect(state.workers).toHaveLength(2);
    expect(state.workers[0].options.resourceLimits.maxOldGenerationSizeMb).toBe(256);
    expect(state.workers[0].options.execArgv).toEqual([]);
    await vi.advanceTimersByTimeAsync(SPREADSHEET_TIMEOUT_MS);
    await Promise.all([firstCheck, secondCheck]);
    expect(state.workers.every(worker => worker.terminate.mock.calls.length === 1)).toBe(true);
    const next = readSpreadsheetRows(Buffer.from("id"), "text/csv");
    state.workers[2].emit("message", { rows: [["id"]] });
    expect(await next).toEqual([["id"]]);
    expect(state.workers[2].terminate).toHaveBeenCalledOnce();
  });
  it("fails closed on worker errors and early exit without leaking diagnostics", async () => {
    for (const event of ["error", "exit"]) {
      const pending = readSpreadsheetRows(Buffer.from("id"), "text/csv");
      state.workers.at(-1).emit(event, new Error("private-canary"));
      await expect(pending).rejects.not.toThrow("private-canary");
    }
  });
});
