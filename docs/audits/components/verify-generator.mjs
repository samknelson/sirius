// Opt-in synthetic fixture, not a permanent CI suite or an application boot.
// node --import tsx docs/audits/components/verify-generator.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { componentAudit } from "../../../scripts/tools/audit-components.ts";
import { readDefinition, discoverComponentDirectories } from "../../../scripts/optional-components.ts";
import { checkDeclaredDependencies } from "../../../shared/component-prerequisites.ts";

const cache = resolve("scratch/.cache/component-audit");
mkdirSync(cache, { recursive: true });
const root = mkdtempSync(resolve(cache, "fixture-"));
const files = [];
function put(path, contents) {
  mkdirSync(dirname(resolve(root, path)), { recursive: true });
  writeFileSync(resolve(root, path), contents);
  files.push(path);
}
try {
  put("tsconfig.json", JSON.stringify({ compilerOptions: {
    module: "ESNext", moduleResolution: "Bundler", paths: { "@shared/*": ["shared/*"] },
  } }));
  put("shared/components.ts", `export const componentRegistry = [{id:"event"}, {id:"core.empty"}, {id:"core.stub"}];`);
  put("shared/schema.ts", "export {};");
  for (const id of ["alpha", "beta", "gamma", "delta", "epsilon", "debug"]) {
    put(`components/${id}/component.json`, JSON.stringify({
      definition: "shared/component.ts", storage: "server/storage.ts", server: ["server/feature.ts"],
    }));
    put(`components/${id}/shared/component.ts`, `export const component = {id:${JSON.stringify(id)}, dependsOnComponents:${JSON.stringify(id === "alpha" ? ["delta"] : [])}};`);
    put(`components/${id}/server/storage.ts`, `export function createStorage(){return {${id}Feature:{}};}`);
    put(`components/${id}/server/feature.ts`, id === "alpha" ? `
      import { betaFunction } from "../../beta/server/feature";
      import type { BetaInterface } from "../../beta/server/feature";
      import { deltaFunction } from "../../delta/server/feature";
      import { gammaFunction, neutral } from "@shared/compat";
      import * as namespace from "@shared/compat";
      namespace.gammaFunction();
      storage["betaFeature"];
      const componentMention = "event";
      export function alphaFunction(){}
    ` : `export interface ${id === "beta" ? "BetaInterface" : "Example"}{}
      export function ${id}Function(){}
      ${id === "beta" ? 'import {neutral} from "@shared/compat"; class Local { events=[]; method(){return this.events;} }' : ""}`);
  }
  put("components/alpha/tests/example.test.ts", 'import {epsilonFunction} from "../../epsilon/server/feature";');
  put("components/alpha/scripts/migrate/001_example.ts", 'import {epsilonFunction} from "../../../epsilon/server/feature";');
  put("shared/compat.ts", 'export {gammaFunction} from "../components/gamma/server/feature"; export const neutral=1;');
  put("server/bridge.ts", 'export {alphaFunction} from "../components/alpha/server/feature";');
  put("server/generated/example.ts", 'import {betaFunction} from "../../components/beta/server/feature";');
  put("server/logger.ts", 'const level = "debug";');
  put("components/core.empty/component.json", '{"coreRegistered":true}');
  put("components/core.stub/component.json", '{"coreRegistered":true,"schema":["shared/stub.ts"]}');
  put("components/core.stub/shared/stub.ts", "export type Stub = string;");
  for (const id of ["sitespecific.bao.s1migration", "sitespecific.freeman.edls_migrate"]) {
    put(`components/${id}/component.json`, '{"definition":"shared/component.ts","server":["server/feature.ts"]}');
    put(`components/${id}/shared/component.ts`, `export const component={id:${JSON.stringify(id)}};`);
    put(`components/${id}/server/feature.ts`, 'import {gammaFunction} from "../../gamma/server/feature";');
  }
  const audit = componentAudit(root, files);
  const row = id => audit.rows.find(r => r.id === id);
  assert.equal(audit.rows.length, 11);
  assert.deepEqual(audit.rows.map(r => r.id), [...audit.rows.map(r => r.id)].sort());
  assert.deepEqual(row("alpha").declared, ["delta"]);
  assert.deepEqual(row("alpha").undeclared, ["beta", "event", "gamma"]);
  assert.deepEqual(row("alpha").mentionOnly, ["event"]);
  assert.deepEqual(row("beta").undeclared, []); // neutral barrel export and this.events are not dependencies
  assert.equal(row("alpha").status, "Moved but still referenced in core");
  assert.equal(row("beta").status, "Fully moved out of core"); // generated bridge does not count
  assert.equal(row("event").status, "Not moved");
  assert.equal(row("core.empty").status, "Not moved");
  assert.equal(row("core.stub").status, "Moved but still referenced in core");
  assert.equal(row("debug").status, "Fully moved out of core");
  assert.equal(audit.excludedLiterals.length, 1);
  for (const kind of ["import", "type-import", "import-via-barrel", "namespace-import-via-barrel", "storage"]) {
    assert.ok(audit.edges.some(e => e.from === "alpha" && e.kind === kind), kind);
  }
  assert.ok(audit.edges.some(e => e.to === "epsilon" && e.scope === "test"));
  assert.ok(audit.edges.some(e => e.to === "epsilon" && e.scope === "migration"));
  assert.equal(audit.unresolvedImports.length, 0);
  for (const id of ["sitespecific.bao.s1migration", "sitespecific.freeman.edls_migrate"]) {
    assert.equal(row(id).dependencyReviewIgnored, true);
    assert.deepEqual(row(id).undeclared, []);
    assert.ok(audit.edges.some(e => e.from === id && e.to === "gamma" && !e.declared));
  }
  // Optional metadata must classify evidence without granting any lifecycle
  // prerequisite or generating phantom runtime observations.
  put("components/alpha/shared/component.ts", `export const component = {
    id:"alpha", dependsOnComponents:["delta"], optionalReferences:["beta","absent.target"]};`);
  put("components/beta/shared/component.ts", `export const component = {
    id:"beta", optionalReferences:["alpha"]};`);
  const optionalAudit = componentAudit(root, files);
  const alpha = optionalAudit.rows.find(r => r.id === "alpha");
  assert.deepEqual(alpha.declared, ["delta"]);
  assert.deepEqual(alpha.optional, ["absent.target", "beta"]);
  assert.deepEqual(alpha.undeclared, ["event", "gamma"]);
  assert.deepEqual(alpha.optionalObserved, ["beta"]);
  assert.deepEqual(alpha.optionalStructural, ["beta"]);
  assert.ok(optionalAudit.edges.some(e => e.from === "alpha" && e.to === "beta" && e.optionalDeclared && !e.declared));
  assert.ok(!optionalAudit.edges.some(e => e.from === "beta" && e.to === "alpha"));
  // Missing optional source and reciprocal optional references are legal.
  assert.ok(discoverComponentDirectories(root).find(c => c.id === "alpha").optionalReferences.includes("absent.target"));
  for (const literal of ['["alpha"]', '["beta","beta"]', '[""]', '["Bad ID"]', '["delta"]', '"beta"']) {
    assert.throws(() => readDefinition("fixture.ts",
      `export const component={id:"alpha",dependsOnComponents:["delta"],optionalReferences:${literal}};`),
      /optionalReferences|both required and optional/);
  }
  const checks = [];
  assert.deepEqual(await checkDeclaredDependencies(
    { id: "alpha", dependsOnComponents: ["delta"], optionalReferences: ["beta", "absent.target"] },
    id => { checks.push(id); return { id, name: id }; },
    () => false,
    async () => { throw new Error("No optional table probes allowed"); },
  ), [{ componentId: "delta", componentName: "delta", reason: "disabled", missingTables: [] }]);
  assert.deepEqual(checks, ["delta"]);
  assert.throws(() => readDefinition("fixture.ts",
    'export const component={id:"alpha",schemaManifest:{optionalReferences:["beta"]}};'), /top level/);
  put("shared/components.ts", `export const componentRegistry = [
    {id:"event",optionalReferences:["alpha"]}, {id:"core.empty"}, {id:"core.stub"}];`);
  assert.ok(discoverComponentDirectories(root).some(c => c.id === "alpha"));
  put("components/alpha/shared/component.ts", 'export const component={id:"alpha",dependsOnComponents:["beta"]};');
  put("components/beta/shared/component.ts", 'export const component={id:"beta",dependsOnComponents:["alpha"]};');
  assert.throws(() => discoverComponentDirectories(root), /dependency cycle/);
  console.log(JSON.stringify({
    passed: true,
    covered: ["complete alphabetical registry", "three relocation states", "core-registered placeholders",
      "declared vs undeclared", "aliases/direct/type/barrel/namespace imports", "storage access",
      "ID-only caveat", "generated/test/migration exclusion", "owner-approved migration review exclusions retain rows and evidence",
      "no neutral-barrel, this.events or debug log-level false positive",
      "optional classification preserves structural evidence", "missing optional source and reciprocal links",
      "optional metadata validation", "optional references never enter prerequisite checks"],
    safety: "Tiny temporary source files only; no application, database, vendor calls or installed-state changes.",
  }, null, 2));
} finally { rmSync(root, { recursive: true, force: true }); }
