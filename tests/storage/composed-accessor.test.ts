/**
 * Invariants for the self-declaring storage registry and composed `storage` object.
 *
 * Every storage module declares its own `defineStorage({ name, readCache?, logging?, build })`
 * definition in `server/storage/registry.ts`, which applies read-cache inside logging once
 * and caches the singleton lazily. `DatabaseStorage` and `components/<id>/server/storage.ts`
 * expose lazy getter descriptors backed by `getStorage(...)`.
 */
import { describe, expect, it, vi } from "vitest";

const stubClient = vi.hoisted(() => {
  const chain: any = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") {
          return (resolve: (value: unknown) => unknown) => Promise.resolve([]).then(resolve);
        }
        if (typeof prop === "symbol") return undefined;
        return () => chain;
      },
    },
  );
  return {
    select: () => chain,
    selectDistinct: () => chain,
    execute: async () => ({ rows: [] }),
  };
});

vi.mock("../../server/storage/transaction-context", async () => (await import("./fixtures/storage-mocks")).createTransactionContextMock({
  getClient: () => stubClient,
  isInTransaction: () => false,
  getCurrentTransaction: () => undefined,
  onAfterCommit: (callback: () => void) => callback(),
  runOutsideTransaction: <T>(fn: () => T) => fn(),
  runInTransaction: async <T>(fn: () => Promise<T>) => fn(),
  runWithTransaction: async <T>(_tx: unknown, fn: () => Promise<T>) => fn(),
  runInSavepoint: async <T>(fn: () => Promise<T>) => fn(),
}));

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { DatabaseStorage, storage } from "../../server/storage/database";
import { createUnifiedOptionsStorage } from "../../server/storage/unified-options";

/** Placed on a storage object by `withStorageLogging`. */
const LOGGING_WRAPPED = Symbol.for("sirius.storage.loggingWrapped");

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

/**
 * Storage definitions that use a `postWrap` decorator returning a spread copy
 * (`{ ...wrapped }`), which keeps the logging behaviour while dropping the
 * non-enumerable marker symbol.
 */
const REBUILT_AFTER_WRAPPING = new Set(["pluginConfigs"]);

function storageSourceFiles(): string[] {
  const walk = (dir: string, out: string[] = []): string[] => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) out.push(full);
    }
    return out;
  };
  const files = walk(path.join(REPO_ROOT, "server/storage"));
  const componentsDir = path.join(REPO_ROOT, "components");
  for (const entry of fs.readdirSync(componentsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(componentsDir, entry.name, "server/storage");
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) files.push(...walk(dir));
  }
  return files.sort();
}

function factoryBase(name: string): string {
  return name.replace(/^create/, "").replace(/Impl$/, "").replace(/Storage$/, "").toLowerCase();
}

function configBase(name: string): string {
  return name.replace(/LoggingConfig$/, "").toLowerCase();
}

function declaredConfigBases(text: string): Set<string> {
  return new Set(
    [...text.matchAll(/export const (\w*LoggingConfig)\b/g)].map((m) => configBase(m[1])),
  );
}

interface Accessor {
  file: string;
  exportName: string;
  key: string;
  declaresLogging: boolean;
}

/** Every `create…Storage()` helper that resolves a mounted storage via `getStorage(def)`. */
function discoverAccessors(): Accessor[] {
  const found: Accessor[] = [];
  for (const file of storageSourceFiles()) {
    const text = fs.readFileSync(file, "utf8");
    if (!/\bgetStorage\s*\(/.test(text)) continue;
    const configBases = declaredConfigBases(text);
    const defNames = new Map<string, string>();
    for (const m of text.matchAll(
      /export const (\w+)\b[^=]*=\s*defineStorage\s*\(\s*\{[^}]*\bname\s*:\s*["']([^"']+)["']/g,
    )) {
      defNames.set(m[1], m[2]);
    }
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    for (const stmt of source.statements) {
      if (!ts.isFunctionDeclaration(stmt) || !stmt.name || !stmt.body) continue;
      if (!/^create\w*Storage$/.test(stmt.name.text)) continue;
      const body = stmt.body.getText(source);
      const defIdent = /\bgetStorage\s*\(\s*(\w+)\s*\)/.exec(body)?.[1];
      if (!defIdent) continue;
      const key = defNames.get(defIdent);
      // Skip helper storages that are not mounted on `storage` (e.g. offlinePostalExport).
      if (!key || key === "offlinePostalExport") continue;
      found.push({
        file: path.relative(REPO_ROOT, file),
        exportName: stmt.name.text,
        key,
        declaresLogging: configBases.has(factoryBase(stmt.name.text)),
      });
    }
  }
  return found;
}

describe("self-declaring storage composition invariants", () => {
  it("every getStorage()-backed accessor resolves to the exact wrapped singleton on storage", async () => {
    const accessors = discoverAccessors();
    expect(accessors.length).toBeGreaterThan(0);

    const unreachable: string[] = [];
    const mismatched: string[] = [];
    const unwrapped: string[] = [];

    for (const accessor of accessors) {
      const mod = (await import(pathToFileURL(path.join(REPO_ROOT, accessor.file)).href)) as Record<
        string,
        unknown
      >;
      const factory = mod[accessor.exportName] as () => Record<PropertyKey, unknown>;
      const part = factory();
      const composed = accessor.key.split(".").reduce<Record<string, any> | undefined>(
        (value, segment) => (value ? value[segment] : undefined),
        storage as unknown as Record<string, any>,
      ) as object | undefined;

      if (!composed) {
        unreachable.push(`${accessor.file} → storage.${accessor.key}`);
        continue;
      }
      if (part !== composed) {
        mismatched.push(`${accessor.file}:${accessor.exportName}() !== storage.${accessor.key}`);
      }
      if (accessor.declaresLogging && !(LOGGING_WRAPPED in part) && !REBUILT_AFTER_WRAPPING.has(accessor.key)) {
        unwrapped.push(`${accessor.file} → storage.${accessor.key}`);
      }
    }

    expect(unreachable).toEqual([]);
    expect(mismatched).toEqual([]);
    expect(unwrapped).toEqual([]);
  });

  it("wires every declared logging config into a defineStorage() declaration in its own module", () => {
    const declared = new Map<string, string>();
    const dormant: string[] = [];

    for (const file of storageSourceFiles()) {
      const text = fs.readFileSync(file, "utf8");
      for (const match of text.matchAll(/export const (\w*LoggingConfig)\b/g)) {
        const name = match[1];
        const rel = path.relative(REPO_ROOT, file);
        declared.set(name, rel);
        if (!new RegExp(`logging\\s*:\\s*${name}\\b`).test(text)) {
          dormant.push(`${name} — declared in ${rel}`);
        }
      }
    }

    expect(declared.size).toBeGreaterThan(0);
    expect(
      dormant,
      "A declared logging config is not passed to defineStorage({ logging: ... }) in its module.",
    ).toEqual([]);
  });

  it("returns the exact same singleton from createUnifiedOptionsStorage() and storage.options", () => {
    const options = createUnifiedOptionsStorage();
    expect(options).toBe(storage.options);
    const spy = vi.spyOn(storage.options, "getAllTypes").mockReturnValue([]);
    expect(options.getAllTypes()).toEqual([]);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("exposes core and optional component storages as lazy getter descriptors", () => {
    for (const key of ["workers", "employers", "comm", "options"] as const) {
      const desc = Object.getOwnPropertyDescriptor(DatabaseStorage.prototype, key);
      expect(desc, `DatabaseStorage.prototype.${key} descriptor`).toBeDefined();
      expect(typeof desc?.get, `DatabaseStorage.prototype.${key} getter`).toBe("function");
    }
    for (const key of ["bookmarks", "cardchecks", "grievances", "workerSkills"] as const) {
      const desc = Object.getOwnPropertyDescriptor(storage, key);
      expect(desc, `storage.${key} descriptor`).toBeDefined();
      expect(typeof desc?.get, `storage.${key} getter`).toBe("function");
    }
  });
});
