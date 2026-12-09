/**
 * The accessors that stand in front of the composed storage.
 *
 * A storage module that declares a logging or read-cache config exports two
 * factories: the raw `create…StorageImpl()`, which only its assembly calls,
 * and `create…Storage()`, which hands back the one wrapped instance the
 * assembly built. Nothing at compile time can tell the two apart — both
 * return the same interface — so a mistake here is silent: callers keep
 * working, and their writes quietly stop being audited.
 *
 * These assertions are about the plumbing in server/storage/composed.ts, not
 * about any one module's behaviour: the accessor must reach the composed
 * instance, and that instance must be wrapped.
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

vi.mock("../../server/storage/transaction-context", () => ({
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
import { storage } from "../../server/storage/database";
import { composedStoragePart, getComposedStorage } from "../../server/storage/composed";
import { createUnifiedOptionsStorage } from "../../server/storage/unified-options";

/** Placed on a storage object by `withStorageLogging`. */
const LOGGING_WRAPPED = Symbol.for("sirius.storage.loggingWrapped");

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

/**
 * Composed parts that a decorator rebuilds with `{ ...storage }` after the
 * assembly wrapped them. The spread keeps the behaviour and drops the
 * non-enumerable marker, so the symbol check cannot see the wrapper that is
 * genuinely there underneath.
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


/**
 * A factory and the config that belongs to it share a name:
 * `createWorkerHoursStorage(Impl)` ↔ `workerHoursLoggingConfig`. A module can
 * hold several storages and declare a config for only some of them — the comm
 * module audits the comm itself, not the per-medium rows hanging off it — so
 * the pairing is by name, never "this module declares a config somewhere".
 */
function factoryBase(name: string): string {
  return name.replace(/^create/, "").replace(/Impl$/, "").replace(/Storage$/, "").toLowerCase();
}

function configBase(name: string): string {
  return name.replace(/LoggingConfig$/, "").toLowerCase();
}

/** The logging-config bases a module declares. */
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

/** Every `create…Storage()` that hands back a part of the composed object. */
function discoverAccessors(): Accessor[] {
  const found: Accessor[] = [];
  for (const file of storageSourceFiles()) {
    const text = fs.readFileSync(file, "utf8");
    const hasComposed = /composedStoragePart\s*[<(]/.test(text);
    const hasGetStorage = /\bgetStorage\s*\(/.test(text);
    if (!hasComposed && !hasGetStorage) continue;
    const configBases = declaredConfigBases(text);
    const defNames = new Map<string, string>();
    for (const m of text.matchAll(/export const (\w+)\b[^=]*=\s*defineStorage\s*\(\s*\{[^}]*\bname\s*:\s*["']([^"']+)["']/g)) {
      defNames.set(m[1], m[2]);
    }
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    for (const stmt of source.statements) {
      if (!ts.isFunctionDeclaration(stmt) || !stmt.name || !stmt.body) continue;
      if (!/^create\w*Storage$/.test(stmt.name.text)) continue;
      const body = stmt.body.getText(source);
      let key = /composedStoragePart\s*(?:<[^>]*>)?\(\s*"([^"]+)"/.exec(body)?.[1];
      if (!key) {
        const defIdent = /\bgetStorage\s*\(\s*(\w+)\s*\)/.exec(body)?.[1];
        if (defIdent) {
          const candidate = defNames.get(defIdent);
          // Skip helper storages that are not mounted on `storage` (e.g. offlinePostalExport).
          if (candidate && candidate !== "offlinePostalExport") key = candidate;
        }
      }
      if (!key) continue;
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

describe("composed storage accessors", () => {
  it("publishes the one assembled instance", () => {
    expect(getComposedStorage()).toBe(storage);
  });

  it("every accessor reaches the composed, wrapped storage it names", async () => {
    const accessors = discoverAccessors();
    expect(accessors.length).toBeGreaterThan(0);

    const unreachable: string[] = [];
    const unwrapped: string[] = [];
    for (const accessor of accessors) {
      const mod = (await import(pathToFileURL(path.join(REPO_ROOT, accessor.file)).href)) as Record<
        string,
        unknown
      >;
      const factory = mod[accessor.exportName] as () => Record<PropertyKey, unknown>;
      const part = factory();
      // A part under a namespace is named by its dotted path, e.g. "trust.wmb".
      const composed = accessor.key.split(".").reduce<Record<string, any> | undefined>(
        (value, segment) => (value ? value[segment] : undefined),
        storage as unknown as Record<string, any>,
      ) as object | undefined;
      if (!composed) {
        unreachable.push(`${accessor.file} → storage.${accessor.key}`);
        continue;
      }
      // The proxy forwards `ownKeys` to the composed part, so matching keys
      // means the accessor resolved to that part rather than to a copy.
      expect(Object.keys(part).sort(), `${accessor.exportName}()`).toEqual(
        Object.keys(composed).sort(),
      );
      // A dormant config: the module declares logging, the assembly forgot it.
      if (accessor.declaresLogging && !(LOGGING_WRAPPED in part) && !REBUILT_AFTER_WRAPPING.has(accessor.key)) {
        unwrapped.push(`${accessor.file} → storage.${accessor.key}`);
      }
    }

    expect(
      unreachable,
      "An accessor names a part no assembly composes; add it to server/storage/database.ts " +
        "or components/<id>/server/storage.ts.",
    ).toEqual([]);
    expect(
      unwrapped,
      "The module declares a logging config that its assembly never applied, so these writes " +
        "are not audited. Wrap the instance with withStorageLogging where it is assembled.",
    ).toEqual([]);
  });

  it("assembles every logging config its storage module declares", () => {
    // Static, because most modules have no accessor yet: for each factory
    // defined in a module that declares a logging config, the assembly must
    // either wrap the instance or hand the config to the factory.
    const loggingFactories = new Map<string, string>();
    for (const file of storageSourceFiles()) {
      const text = fs.readFileSync(file, "utf8");
      const configBases = declaredConfigBases(text);
      if (configBases.size === 0) continue;
      for (const match of text.matchAll(/export function (create\w*Storage\w*)\s*\(/g)) {
        if (!configBases.has(factoryBase(match[1]))) continue;
        loggingFactories.set(match[1], path.relative(REPO_ROOT, file));
      }
    }
    expect(loggingFactories.size).toBeGreaterThan(0);

    const assemblies = [path.join(REPO_ROOT, "server/storage/database.ts")];
    const componentsDir = path.join(REPO_ROOT, "components");
    for (const entry of fs.readdirSync(componentsDir, { withFileTypes: true })) {
      const file = path.join(componentsDir, entry.name, "server/storage.ts");
      if (entry.isDirectory() && fs.existsSync(file)) assemblies.push(file);
    }

    const bare: string[] = [];
    for (const file of assemblies) {
      const text = fs.readFileSync(file, "utf8");
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
      // Names handed to withStorageLogging() anywhere in this assembly: a
      // factory result is often bound first and wrapped on the next line.
      const wrappedNames = new Set(
        [...text.matchAll(/withStorageLogging\(\s*([A-Za-z_$][\w$.]*)\s*,/g)].map((m) => m[1]),
      );
      const visit = (node: ts.Node, insideWrapper: boolean): void => {
        let wrapped = insideWrapper;
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const name = node.expression.text;
          if (name === "withStorageLogging") wrapped = true;
          else if (loggingFactories.has(name) && !wrapped) {
            // Bound to a name that is wrapped later, or given its config to
            // apply internally — both are the assembly making the decision.
            const binding = ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)
              ? node.parent.name.text
              : undefined;
            const configArgument = node.arguments.some(
              (arg) => ts.isIdentifier(arg) && /LoggingConfig$/.test(arg.text),
            );
            if (!configArgument && !(binding && wrappedNames.has(binding))) {
              const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
              bare.push(
                `${path.relative(REPO_ROOT, file)}:${line + 1} ${name}() — config declared in ${loggingFactories.get(name)}`,
              );
            }
          }
        }
        ts.forEachChild(node, (child) => visit(child, wrapped));
      };
      ts.forEachChild(source, (child) => visit(child, false));
    }

    expect(
      bare,
      "A storage module declares a logging config that its assembly never applies — the writes " +
        "look audited in the module and are not. Wrap the instance with withStorageLogging().",
    ).toEqual([]);
  });

  it("applies every declared logging config somewhere", () => {
    // The pairing above is by name, so a config whose factory is named
    // differently would otherwise go unchecked. Every declared config must at
    // least be handed to withStorageLogging, or passed to a composite that
    // applies it, in an assembly or a composite storage module.
    const declared = new Map<string, string>();
    const selfApplied = new Set<string>();
    for (const file of storageSourceFiles()) {
      const text = fs.readFileSync(file, "utf8");
      for (const match of text.matchAll(/export const (\w*LoggingConfig)\b/g)) {
        const name = match[1];
        declared.set(name, path.relative(REPO_ROOT, file));
        if (new RegExp(`logging\\s*:\\s*${name}\\b`).test(text)) {
          selfApplied.add(name);
        }
      }
    }
    expect(declared.size).toBeGreaterThan(0);

    const appliers = [path.join(REPO_ROOT, "server/storage/database.ts")];
    const componentsDir = path.join(REPO_ROOT, "components");
    for (const entry of fs.readdirSync(componentsDir, { withFileTypes: true })) {
      const file = path.join(componentsDir, entry.name, "server/storage.ts");
      if (entry.isDirectory() && fs.existsSync(file)) appliers.push(file);
    }
    const applied = appliers.map((file) => fs.readFileSync(file, "utf8")).join("\n");

    const dormant = [...declared]
      .filter(([name]) => !selfApplied.has(name) && !new RegExp(`\\b${name}\\b`).test(applied))
      .map(([name, file]) => `${name} — declared in ${file}`);

    expect(
      dormant,
      "A declared logging config is never applied by an assembly, so the module reads as " +
        "audited while its writes are not. Apply it where the storage is composed.",
    ).toEqual([]);
  });

  it("forwards calls to the composed instance rather than copying it", () => {
    const options = createUnifiedOptionsStorage();
    const spy = vi.spyOn(storage.options, "getAllTypes").mockReturnValue([]);
    expect(options.getAllTypes()).toEqual([]);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("names the missing part when a key was never composed", () => {
    const absent = composedStoragePart("neverComposed" as never) as Record<string, unknown>;
    expect(() => absent.anything).toThrow(/neverComposed is not part of the composed storage/);
  });

  it("attaches optional component storages as lazy getter descriptors", () => {
    for (const key of ["bookmarks", "cardchecks", "grievances", "workerSkills"] as const) {
      const desc = Object.getOwnPropertyDescriptor(storage, key);
      expect(desc, `storage.${key} descriptor`).toBeDefined();
      expect(typeof desc?.get, `storage.${key} getter`).toBe("function");
    }
  });
});
