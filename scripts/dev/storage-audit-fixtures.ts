/** Small in-memory probes. No app, database, network or Vitest collection. */
import assert from "node:assert/strict";
import { analyze } from "../tools/storage-audit/engine";

const source = new Map([
  ["server/storage/middleware/logging.ts", `
export function withStorageLogging<T>(storage: T, config: unknown): T { return storage; }
`],
  ["server/storage/c.ts", `
import { withStorageLogging as wrap } from "./middleware/logging";
function createCStorageImpl() { return { get() {} }; }
export function createCStorage() { return wrap(createCStorageImpl(), { methods: { get: {} } }); }
`],
  ["server/storage/query.ts", `
interface Queries { read(): void }
export function createReportQueries(): Queries { return { read: () => {} }; }
interface Wrapped { bulkUpdate(): void; keep(): void }
function createWrappedStorageInternal(): Wrapped { return { bulkUpdate() {}, keep() {} }; }
export function withAuditedPluginConfigBulkOperations(storage: Wrapped): Wrapped {
 return { ...storage, bulkUpdate() { storage.keep(); } };
}
export function createWrappedStorage() {
 return withAuditedPluginConfigBulkOperations(createWrappedStorageInternal());
}
`],
  ["server/storage/unsupported.ts", `
function unconventionalBuilder() { return { mystery() {} }; }
`],
  ["server/storage/database.ts", `
import { createBStorage, type B } from "./b";
export class DatabaseStorage {
 b: B;
 constructor() { this.b = createBStorage(); }
}
export const storage = new DatabaseStorage();
`],
  ["server/storage/a.ts", `
export interface A { get(): void; onlyTest(): void; dead(): void; inside(): void; dynamic(): void; internalOnly(): void; forwarded(): void; }
export function createAStorage(): A {
 const storage: A = {
   get() {}, onlyTest() {}, dead() {}, inside() { this.get(); this.internalOnly(); },
   dynamic() {}, internalOnly() {}, forwarded() {}
 };
 return storage;
}
export const standaloneStorage = { ping() {} };
export const loggingConfig = { methods: { dead: { enabled: true } } };
`],
  ["components/demo/server/storage.ts", `
import { createAStorage } from "../../../server/storage/a";
export function createStorage() { const localStorage = createAStorage(); return { nested: { a: localStorage } }; }
export type ComponentStorage = ReturnType<typeof createStorage>;
export function createForwardingStorage() {
 const a = createAStorage();
 return { forwarded: a.forwarded };
}
`],
  ["server/storage/b.ts", `
export interface B { get(): void; noCaller(): void; toolOnly(): void; hookOnly(): void }
export function createBStorage(): B { return { get() {}, noCaller() {}, toolOnly() {}, hookOnly() {} }; }
export const logging = {
 methods: { noCaller: { enabled: true, before: (_args: unknown[], s: B) => s.hookOnly() } }
};
`],
  ["scripts/tools/use.ts", `
import { createBStorage } from "../../server/storage/b";
createBStorage().toolOnly();
`],
  ["server/use.ts", `
import { createAStorage, standaloneStorage } from "./storage/a";
import { createBStorage } from "./storage/b";
import { createStorage } from "../components/demo/server/storage";
import type { ComponentStorage } from "../components/demo/server/storage";
import { storage as db } from "./storage/database";
import { createCStorage } from "./storage/c";
import { createReportQueries, createWrappedStorage } from "./storage/query";
const a = createAStorage();
const alias = a;
const { inside: run } = alias;
run();
interface Slice { get(): void }
function injected(s: Slice) { s.get(); }
injected(a);
const b = createBStorage();
const KEY = "get";
b[KEY]();
createStorage().nested.a.get?.();
function componentInjected(storage: ComponentStorage) { storage.nested.a.get(); }
componentInjected(createStorage());
standaloneStorage.ping();
db.b.get();
const { b: nestedStore } = db;
nestedStore.get();
createCStorage().get();
createReportQueries().read();
createWrappedStorage().bulkUpdate();
const callback = a.get.bind(a);
const { dynamic } = a;
const key: string = Math.random() ? "dynamic" : "dead";
a[key]();
`],
  ["tests/use.test.ts", `
import { createAStorage } from "../server/storage/a";
createAStorage().onlyTest();
`],
]);
const first = analyze("/storage-audit-fixture", [...source.keys()].sort(), source);
const second = analyze("/storage-audit-fixture", [...source.keys()].sort(), source);
assert.deepEqual(first, second, "unchanged source must produce identical analysis");
assert.equal(first.errors.length, 0);
assert.equal(first.converged, true);
const a = (name: string) => first.methods.find(m => m.name === name && m.implementation.file === "server/storage/a.ts")!;
assert.equal(first.methods.length, 17);
assert.equal(a("onlyTest").classification, "test-only");
assert.equal(a("dead").callers.length, 0, "logging metadata is not a caller");
assert(a("dead").uncertainties.some(c => c.kind === "unknown-key-access"));
assert(a("get").callers.some(c => c.context === "internal-storage"));
assert(a("get").callers.some(c => c.text === "s.get()"), "structural injection");
assert(a("get").callers.some(c => c.text === "storage.nested.a.get()"), "ReturnType component contract");
assert(a("get").callers.some(c => c.kind === "bound-callback/reference"));
assert(a("inside").callers.some(c => c.text === "run()"), "destructured function alias");
assert(a("ping").callers.some(c => c.text === "standaloneStorage.ping()"));
const b = first.methods.find(m => m.implementation.file === "server/storage/b.ts")!;
assert(b.callers.some(c => c.text === "b[KEY]()"));
assert(!b.callers.some(c => c.text === "s.get()"), "same-named methods must not be conflated");
assert(b.callers.some(c => c.text === "db.b.get()"), "singleton constructor assembly");
assert(b.callers.some(c => c.text === "nestedStore.get()"), "destructured nested store");
const c = first.methods.find(m => m.implementation.file === "server/storage/c.ts")!;
assert(c.callers.some(c => c.text === "createCStorage().get()"), "aliased wrapper and implementation factory");
const wrapped = first.methods.filter(m => m.name === "bulkUpdate");
assert.equal(wrapped.length, 2, "wrapper override and underlying method are distinct implementations");
assert.equal(wrapped.filter(m => m.callers.some(c => c.text === "createWrappedStorage().bulkUpdate()")).length, 1,
  "the wrapper call does not call the replaced implementation");
assert(first.methods.find(m => m.name === "read")?.callers.some(c => c.text === "createReportQueries().read()"));
assert(a("get").aliases.some(x => x.includes("nested.a.get")));
assert.equal(a("get").exposure, "factory-only", "factory-local instances are not standalone singleton exports");
assert.equal(a("internalOnly").classification, "internal-storage-only");
assert.equal(a("forwarded").callers.length, 0, "forwarding assembly is not a reference consumer");
const bMethod = (name: string) => first.methods.find(m => m.implementation.file === "server/storage/b.ts" && m.name === name)!;
assert.equal(bMethod("noCaller").classification, "no caller found");
assert.equal(bMethod("toolOnly").classification, "tool/oneoff/migration-only");
assert.equal(bMethod("hookOnly").classification, "internal-storage-only", "executable logging hook is a caller");
assert(!first.methods.some(m => m.name === "injected"), "application functions are not storage implementations");
assert(first.coverage.storageFiles.find(f => f.file === "server/storage/unsupported.ts")
  ?.unclaimedMethodSyntax.some(m => m.name === "mystery"), "unsupported definitions remain visible");
const broken = new Map([["server/storage/broken.ts", "export function createBrokenStorage() { return { broken( }"]]);
assert(analyze("/storage-audit-fixture", [...broken.keys()], broken).errors.length > 0,
  "syntax failures must not be a clean scan");
console.log("storage-audit: deterministic source fixtures passed");
