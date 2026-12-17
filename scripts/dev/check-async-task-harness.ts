#!/usr/bin/env tsx
/**
 * Check Async Task Harness Usage
 *
 * Detached background work in Sirius must run through the shared async-task
 * harness (`startAsyncTask` / `runAsyncTask` in `server/services/async-tasks`)
 * or a registered cron plugin (`server/plugins/system/cron/`) so every long-
 * running job has database-backed visibility, heartbeats, orphan recovery, and
 * cooperative cancellation.
 *
 * What this rule flags in production server code (`server/` and
 * `components/<id>/server/`):
 *
 *  1. Direct `node-cron` imports or `cron.schedule(` / `cron.createTask(`
 *     outside `server/plugins/system/cron/scheduler.ts`.
 *  2. Unapproved `setInterval(` loops outside the documented infrastructure
 *     allowlist (process heartbeats, cache watchers, WS keepalive, runner
 *     heartbeats).
 *  3. Unapproved detached fire-and-forget async launches
 *     (`setImmediate(async ...)` or `void (async () => ...)`), outside the
 *     documented infrastructure allowlist.
 *  4. Unapproved self-rescheduling `setTimeout` loops (direct or mutually
 *     recursive callbacks that re-arm themselves via `setTimeout`), outside
 *     the documented infrastructure allowlist.
 *
 * Normal short-lived `async`/`await` route handlers, storage methods, and
 * helpers are untouched.
 *
 * Run with:  npx tsx scripts/dev/check-async-task-harness.ts
 *
 * Exits 0 on pass, 1 on violations.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

const SCANNED_EXTENSIONS = [".ts", ".js"];

/** Only the cron scheduler itself may import node-cron or schedule tasks. */
const CRON_ALLOWLIST = new Set<string>([
  "server/plugins/system/cron/scheduler.ts",
]);

/**
 * Infrastructure timers that intentionally run outside per-task tracking
 * (or serve as secondary heartbeats inside a harness-managed runner).
 */
const INTERVAL_ALLOWLIST = new Map<string, string>([
  [
    "server/services/async-tasks/harness.ts",
    "async-task harness itself: heartbeat and cooperative cancel poller",
  ],
  [
    "server/services/websocket.ts",
    "WebSocket connection ping/pong keepalive timer",
  ],
  [
    "server/services/component/cache.ts",
    "component-state cache invalidation poller",
  ],
  [
    "server/services/configuration-coherency.ts",
    "cross-process configuration revision poll timer",
  ],
  [
    "server/plugins/system/oneoff/runner.ts",
    "oneoff job_runs heartbeat/cancel bridge alongside startAsyncTask",
  ],
  [
    "server/plugins/wizards/dispatcher.ts",
    "wizard step progress heartbeat bridge alongside startAsyncTask",
  ],
  [
    "server/plugins/wizards/validation-run.ts",
    "wizard validation heartbeat bridge alongside startAsyncTask",
  ],
  [
    "server/plugins/wizards/process-run.ts",
    "wizard process heartbeat bridge alongside startAsyncTask",
  ],
  [
    "components/sitespecific.freeman.edls_migrate/server/modules/sitespecific/freeman/edls-migrate/import.ts",
    "temporary Freeman cutover migration tool (excluded from framework churn)",
  ],
]);

/**
 * Short-lived infrastructure side effects or single-flight queue drainers that
 * intentionally use fire-and-forget async blocks rather than tracked user tasks.
 */
const DETACHED_ASYNC_ALLOWLIST = new Map<string, string>([
  [
    "server/storage/middleware/logging.ts",
    "best-effort audit log write after storage mutation",
  ],
  [
    "server/modules/webservices/index.ts",
    "best-effort usage counter write after HTTP response closes",
  ],
  [
    "server/services/websocket.ts",
    "per-message WebSocket frame dispatch",
  ],
  [
    "server/auth/sign-in-events.ts",
    "best-effort post-login history/event side effect",
  ],
  [
    "server/auth/providers/local.ts",
    "best-effort post-login side effect in local auth provider",
  ],
  [
    "server/plugins/system/oneoff/runner.ts",
    "oneoff heartbeat tick callback inside harness-managed run",
  ],
  [
    "components/trust.benefits.scan/server/services/wmb-auto-rescan.ts",
    "single-flight queue drainer for auto-enqueued benefit scans",
  ],
  [
    "components/sitespecific.bao/server/services/bao-dp-auto-rescan.ts",
    "single-flight queue drainer for BAO auto-rescans",
  ],
  [
    "components/sitespecific.bao/server/services/industry-benefits-rescan.ts",
    "post-commit trigger for industry benefits rescan queue",
  ],
]);

/**
 * Infrastructure timers that intentionally use self-rescheduling `setTimeout`
 * loops (rather than `setInterval` or cron plugins) for serialized heartbeats,
 * lease renewals, leadership retries, or coalesced progress flushes.
 */
const SELF_RESCHEDULING_TIMEOUT_ALLOWLIST = new Map<string, string>([
  [
    "server/services/process-reporter.ts",
    "process telemetry heartbeat observer loop (ProcessReporter)",
  ],
  [
    "server/services/resource-lease.ts",
    "distributed semaphore lease renewal loop (ResourceLease)",
  ],
  [
    "server/plugins/system/cron/ownership.ts",
    "cron scheduler leadership acquisition retry loop (CronOwnership)",
  ],
  [
    "server/services/async-tasks/harness.ts",
    "async-task harness itself: coalesced progress flush reschedule",
  ],
]);

interface Violation {
  file: string;
  line: number;
  kind: string;
  snippet: string;
}

function isProductionServerFile(filePath: string): boolean {
  if (!SCANNED_EXTENSIONS.some((ext) => filePath.endsWith(ext))) return false;
  if (filePath.includes("/tests/") || filePath.includes("/__tests__/")) return false;
  if (filePath.endsWith(".test.ts") || filePath.endsWith(".spec.ts")) return false;
  if (filePath.startsWith("server/")) return true;
  if (/^components\/[^/]+\/server\//.test(filePath)) return true;
  return false;
}

function listCandidateFiles(): string[] {
  const tracked = execSync("git ls-files", { encoding: "utf8" }).split("\n");
  const untracked = execSync("git ls-files --others --exclude-standard", {
    encoding: "utf8",
  }).split("\n");
  const set = new Set<string>();
  for (const f of [...tracked, ...untracked]) {
    if (f && isProductionServerFile(f) && existsSync(f)) set.add(f);
  }
  return Array.from(set).sort();
}

/**
 * Replace line and block comments with spaces while preserving line numbers,
 * so prose comments referencing `node-cron` or `setInterval` do not trigger.
 */
function stripCommentsPreservingLines(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length));
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

interface LexicalScope {
  parent: LexicalScope | null;
  bindings: Map<string, number | null>;
  ownerBindings: Map<string, number | null>;
  thisAliases: Set<string>;
}

interface CallableUnit {
  id: number;
  fnNode: ts.Node;
  bodyNode: ts.Node;
  bodyScope: LexicalScope;
  thisOwnerId: number | null;
  directCalls: Set<number>;
  timeoutCalls: Array<{ line: number; targets: Set<number> }>;
}

function createScope(parent: LexicalScope | null): LexicalScope {
  return {
    parent,
    bindings: new Map(),
    ownerBindings: new Map(),
    thisAliases: new Set(),
  };
}

function unwrapExpression(node: ts.Expression): ts.Expression {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isSatisfiesExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function getPropertyNameText(name: ts.PropertyName): string | null {
  if (
    ts.isIdentifier(name) ||
    ts.isStringLiteral(name) ||
    ts.isNoSubstitutionTemplateLiteral(name)
  ) {
    return name.text;
  }
  return null;
}

function isSetTimeoutCall(call: ts.CallExpression): boolean {
  const expr = unwrapExpression(call.expression);
  if (ts.isIdentifier(expr)) {
    return expr.text === "setTimeout";
  }
  if (ts.isPropertyAccessExpression(expr) && expr.name.text === "setTimeout") {
    const obj = unwrapExpression(expr.expression);
    return (
      ts.isIdentifier(obj) &&
      (obj.text === "globalThis" || obj.text === "global" || obj.text === "window")
    );
  }
  return false;
}

function registerBindingPatternAsNull(
  name: ts.BindingName,
  scope: LexicalScope,
): void {
  if (ts.isIdentifier(name)) {
    scope.bindings.set(name.text, null);
    scope.ownerBindings.set(name.text, null);
    return;
  }
  for (const el of name.elements) {
    if (ts.isBindingElement(el)) {
      registerBindingPatternAsNull(el.name, scope);
    }
  }
}

function resolveBinding(scope: LexicalScope | null, name: string): number | null {
  let cur = scope;
  while (cur) {
    if (cur.bindings.has(name)) return cur.bindings.get(name) ?? null;
    cur = cur.parent;
  }
  return null;
}

function resolveOwnerBinding(
  scope: LexicalScope | null,
  name: string,
): number | null {
  let cur = scope;
  while (cur) {
    if (cur.ownerBindings.has(name)) return cur.ownerBindings.get(name) ?? null;
    cur = cur.parent;
  }
  return null;
}

function isThisAlias(scope: LexicalScope | null, name: string): boolean {
  let cur = scope;
  while (cur) {
    if (cur.thisAliases.has(name)) return true;
    if (cur.bindings.has(name)) return false;
    cur = cur.parent;
  }
  return false;
}

function findBindingScope(
  scope: LexicalScope | null,
  name: string,
): LexicalScope | null {
  let cur = scope;
  while (cur) {
    if (cur.bindings.has(name)) return cur;
    cur = cur.parent;
  }
  return null;
}

/**
 * Detect direct or mutually recursive self-rescheduling `setTimeout` loops
 * using a file-local AST call graph. One-shot timeouts, debounces, TTLs, and
 * `new Promise(resolve => setTimeout(resolve, ms))` delays are not flagged
 * because their timeout callback cannot reach back to the scheduling function.
 */
function findSelfReschedulingTimeoutViolations(
  file: string,
  rawSource: string,
  rawLines: string[],
): Violation[] {
  const scriptKind = file.endsWith(".js") ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    file,
    rawSource,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );

  const units: CallableUnit[] = [];
  const nodeToUnit = new Map<ts.Node, CallableUnit>();
  const nodeToScope = new Map<ts.Node, LexicalScope>();
  const membersByOwner = new Map<number, Map<string, number>>();
  let nextOwnerId = 1;

  const createUnit = (
    fnNode: ts.FunctionLikeDeclarationBase,
    bodyNode: ts.Node,
    parentScope: LexicalScope,
    thisOwnerId: number | null,
  ): CallableUnit => {
    const bodyScope = createScope(parentScope);
    for (const param of fnNode.parameters) {
      registerBindingPatternAsNull(param.name, bodyScope);
    }
    const unit: CallableUnit = {
      id: units.length,
      fnNode,
      bodyNode,
      bodyScope,
      thisOwnerId,
      directCalls: new Set(),
      timeoutCalls: [],
    };
    units.push(unit);
    nodeToUnit.set(fnNode, unit);
    nodeToScope.set(bodyNode, bodyScope);
    return unit;
  };

  // Pass 1: Discover scopes, object/class owners, and named callable units.
  const discover = (
    node: ts.Node,
    scope: LexicalScope,
    thisOwnerId: number | null,
  ): void => {
    if (ts.isFunctionDeclaration(node) && node.body) {
      if (node.name) {
        const unit = createUnit(node, node.body, scope, null);
        scope.bindings.set(node.name.text, unit.id);
        discover(node.body, unit.bodyScope, null);
        return;
      }
      const fnScope = createScope(scope);
      for (const param of node.parameters) {
        registerBindingPatternAsNull(param.name, fnScope);
      }
      nodeToScope.set(node.body, fnScope);
      discover(node.body, fnScope, null);
      return;
    }

    if (ts.isVariableDeclaration(node)) {
      if (ts.isIdentifier(node.name)) {
        const varName = node.name.text;
        const init = node.initializer ? unwrapExpression(node.initializer) : undefined;
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          const fnThisOwner = ts.isArrowFunction(init) ? thisOwnerId : null;
          const unit = createUnit(init, init.body, scope, fnThisOwner);
          scope.bindings.set(varName, unit.id);
          if (ts.isFunctionExpression(init) && init.name) {
            unit.bodyScope.bindings.set(init.name.text, unit.id);
          }
          discover(init.body, unit.bodyScope, fnThisOwner);
          return;
        }
        if (init && init.kind === ts.SyntaxKind.ThisKeyword) {
          scope.thisAliases.add(varName);
          scope.bindings.set(varName, null);
          return;
        }
        if (init && ts.isObjectLiteralExpression(init)) {
          const ownerId = discoverObjectLiteral(init, scope, thisOwnerId);
          scope.bindings.set(varName, null);
          scope.ownerBindings.set(varName, ownerId);
          return;
        }
        scope.bindings.set(varName, null);
        if (node.initializer) discover(node.initializer, scope, thisOwnerId);
        return;
      }
      registerBindingPatternAsNull(node.name, scope);
      if (node.initializer) discover(node.initializer, scope, thisOwnerId);
      return;
    }

    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    ) {
      const rhs = unwrapExpression(node.right);
      if (ts.isArrowFunction(rhs) || ts.isFunctionExpression(rhs)) {
        const targetScope = findBindingScope(scope, node.left.text) ?? scope;
        if ((targetScope.bindings.get(node.left.text) ?? null) === null) {
          const fnThisOwner = ts.isArrowFunction(rhs) ? thisOwnerId : null;
          const unit = createUnit(rhs, rhs.body, scope, fnThisOwner);
          targetScope.bindings.set(node.left.text, unit.id);
          if (ts.isFunctionExpression(rhs) && rhs.name) {
            unit.bodyScope.bindings.set(rhs.name.text, unit.id);
          }
          discover(rhs.body, unit.bodyScope, fnThisOwner);
          return;
        }
      }
    }

    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      const ownerId = nextOwnerId++;
      const members = new Map<string, number>();
      membersByOwner.set(ownerId, members);

      // Register all class method/function members before descending into bodies.
      const memberBodies: Array<{ body: ts.Node; scope: LexicalScope }> = [];
      for (const member of node.members) {
        if (ts.isMethodDeclaration(member) && member.body) {
          const memberName = getPropertyNameText(member.name);
          const unit = createUnit(member, member.body, scope, ownerId);
          if (memberName) members.set(memberName, unit.id);
          memberBodies.push({ body: member.body, scope: unit.bodyScope });
        } else if (ts.isPropertyDeclaration(member) && member.initializer) {
          const init = unwrapExpression(member.initializer);
          const memberName = getPropertyNameText(member.name);
          if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
            const unit = createUnit(init, init.body, scope, ownerId);
            if (memberName) members.set(memberName, unit.id);
            memberBodies.push({ body: init.body, scope: unit.bodyScope });
          } else {
            discover(member.initializer, scope, ownerId);
          }
        } else if (
          (ts.isConstructorDeclaration(member) ||
            ts.isGetAccessorDeclaration(member) ||
            ts.isSetAccessorDeclaration(member)) &&
          member.body
        ) {
          const memberScope = createScope(scope);
          for (const param of member.parameters) {
            registerBindingPatternAsNull(param.name, memberScope);
          }
          nodeToScope.set(member.body, memberScope);
          memberBodies.push({ body: member.body, scope: memberScope });
        } else {
          ts.forEachChild(member, (child) => discover(child, scope, ownerId));
        }
      }
      for (const entry of memberBodies) {
        discover(entry.body, entry.scope, ownerId);
      }
      return;
    }

    if (ts.isObjectLiteralExpression(node)) {
      discoverObjectLiteral(node, scope, thisOwnerId);
      return;
    }

    if (ts.isFunctionExpression(node) && node.name && !nodeToUnit.has(node)) {
      const unit = createUnit(node, node.body, scope, null);
      unit.bodyScope.bindings.set(node.name.text, unit.id);
      discover(node.body, unit.bodyScope, null);
      return;
    }

    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      const fnScope = createScope(scope);
      for (const param of node.parameters) {
        registerBindingPatternAsNull(param.name, fnScope);
      }
      const nextThisOwner = ts.isArrowFunction(node) ? thisOwnerId : null;
      nodeToScope.set(node.body, fnScope);
      discover(node.body, fnScope, nextThisOwner);
      return;
    }

    if (
      ts.isBlock(node) ||
      ts.isModuleBlock(node) ||
      ts.isCaseClause(node) ||
      ts.isDefaultClause(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isCatchClause(node)
    ) {
      const blockScope = createScope(scope);
      if (ts.isCatchClause(node) && node.variableDeclaration) {
        registerBindingPatternAsNull(node.variableDeclaration.name, blockScope);
      }
      nodeToScope.set(node, blockScope);
      ts.forEachChild(node, (child) => discover(child, blockScope, thisOwnerId));
      return;
    }

    ts.forEachChild(node, (child) => discover(child, scope, thisOwnerId));
  };

  const discoverObjectLiteral = (
    node: ts.ObjectLiteralExpression,
    scope: LexicalScope,
    enclosingThisOwnerId: number | null,
  ): number => {
    const ownerId = nextOwnerId++;
    const members = new Map<string, number>();
    membersByOwner.set(ownerId, members);

    const memberBodies: Array<{
      body: ts.Node;
      scope: LexicalScope;
      thisOwner: number | null;
    }> = [];
    for (const prop of node.properties) {
      if (ts.isMethodDeclaration(prop) && prop.body) {
        const memberName = getPropertyNameText(prop.name);
        const unit = createUnit(prop, prop.body, scope, ownerId);
        if (memberName) members.set(memberName, unit.id);
        memberBodies.push({
          body: prop.body,
          scope: unit.bodyScope,
          thisOwner: ownerId,
        });
      } else if (ts.isPropertyAssignment(prop)) {
        const init = unwrapExpression(prop.initializer);
        const memberName = getPropertyNameText(prop.name);
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
          const fnThisOwner = ts.isArrowFunction(init)
            ? enclosingThisOwnerId
            : ownerId;
          const unit = createUnit(init, init.body, scope, fnThisOwner);
          if (memberName) members.set(memberName, unit.id);
          memberBodies.push({
            body: init.body,
            scope: unit.bodyScope,
            thisOwner: fnThisOwner,
          });
        } else {
          discover(prop.initializer, scope, enclosingThisOwnerId);
        }
      } else {
        ts.forEachChild(prop, (child) =>
          discover(child, scope, enclosingThisOwnerId),
        );
      }
    }
    for (const entry of memberBodies) {
      discover(entry.body, entry.scope, entry.thisOwner);
    }
    return ownerId;
  };

  const rootScope = createScope(null);
  nodeToScope.set(sourceFile, rootScope);
  ts.forEachChild(sourceFile, (child) => discover(child, rootScope, null));

  // Pass 2: Collect direct call edges and setTimeout edges for each unit.
  const resolveTargetExpr = (
    rawExpr: ts.Expression,
    scope: LexicalScope,
    thisOwnerId: number | null,
  ): number | null => {
    const expr = unwrapExpression(rawExpr);
    if (ts.isIdentifier(expr)) {
      return resolveBinding(scope, expr.text);
    }
    if (ts.isPropertyAccessExpression(expr)) {
      const obj = unwrapExpression(expr.expression);
      if (
        obj.kind === ts.SyntaxKind.ThisKeyword ||
        (ts.isIdentifier(obj) && isThisAlias(scope, obj.text))
      ) {
        if (thisOwnerId !== null) {
          return membersByOwner.get(thisOwnerId)?.get(expr.name.text) ?? null;
        }
        return null;
      }
      if (ts.isIdentifier(obj)) {
        const objOwner = resolveOwnerBinding(scope, obj.text);
        if (objOwner !== null) {
          return membersByOwner.get(objOwner)?.get(expr.name.text) ?? null;
        }
      }
      return null;
    }
    if (ts.isCallExpression(expr)) {
      const callee = unwrapExpression(expr.expression);
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === "bind") {
        return resolveTargetExpr(callee.expression, scope, thisOwnerId);
      }
    }
    return null;
  };

  const collectCallsInSubtree = (
    root: ts.Node,
    initialScope: LexicalScope,
    initialThisOwnerId: number | null,
    targetSet: Set<number>,
    timeoutList: Array<{ line: number; targets: Set<number> }> | null,
  ): void => {
    const visit = (
      node: ts.Node,
      scope: LexicalScope,
      thisOwnerId: number | null,
    ): void => {
      if (node !== root && nodeToUnit.has(node)) {
        return;
      }
      if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
        return;
      }

      const nextScope = nodeToScope.get(node) ?? scope;
      const nextThisOwner =
        ts.isFunctionExpression(node) && node !== root ? null : thisOwnerId;

      if (ts.isCallExpression(node)) {
        if (isSetTimeoutCall(node) && node.arguments.length >= 1) {
          const line =
            sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
              .line + 1;
          const cbTargets = new Set<number>();
          const arg0 = unwrapExpression(node.arguments[0]);
          const directTarget = resolveTargetExpr(arg0, nextScope, nextThisOwner);
          if (directTarget !== null) {
            cbTargets.add(directTarget);
          } else if (nodeToUnit.has(arg0)) {
            cbTargets.add(nodeToUnit.get(arg0)!.id);
          } else if (ts.isArrowFunction(arg0) || ts.isFunctionExpression(arg0)) {
            const cbScope = nodeToScope.get(arg0.body) ?? nextScope;
            const cbThisOwner = ts.isArrowFunction(arg0) ? nextThisOwner : null;
            collectCallsInSubtree(
              arg0.body,
              cbScope,
              cbThisOwner,
              cbTargets,
              null,
            );
          }
          if (timeoutList) {
            timeoutList.push({ line, targets: cbTargets });
          } else {
            for (const t of cbTargets) targetSet.add(t);
          }
          for (const arg of node.arguments) {
            visit(arg, nextScope, nextThisOwner);
          }
          return;
        }

        const calleeTarget = resolveTargetExpr(
          node.expression,
          nextScope,
          nextThisOwner,
        );
        if (calleeTarget !== null) {
          targetSet.add(calleeTarget);
        }

        const unwrappedCallee = unwrapExpression(node.expression);
        if (ts.isPropertyAccessExpression(unwrappedCallee)) {
          const methodName = unwrappedCallee.name.text;
          if (
            methodName === "then" ||
            methodName === "catch" ||
            methodName === "finally"
          ) {
            for (const arg of node.arguments) {
              const refTarget = resolveTargetExpr(arg, nextScope, nextThisOwner);
              if (refTarget !== null) targetSet.add(refTarget);
            }
          }
        }
      }

      ts.forEachChild(node, (child) => visit(child, nextScope, nextThisOwner));
    };

    visit(root, initialScope, initialThisOwnerId);
  };

  for (const unit of units) {
    collectCallsInSubtree(
      unit.bodyNode,
      unit.bodyScope,
      unit.thisOwnerId,
      unit.directCalls,
      unit.timeoutCalls,
    );
  }

  // Step 3: Build adjacency list and flag any setTimeout whose callback can
  // reach back to its enclosing callable unit.
  const adjacency = new Map<number, Set<number>>();
  for (const unit of units) {
    const out = new Set<number>(unit.directCalls);
    for (const tc of unit.timeoutCalls) {
      for (const target of tc.targets) out.add(target);
    }
    adjacency.set(unit.id, out);
  }

  const canReach = (starts: Set<number>, goal: number): boolean => {
    const visited = new Set<number>();
    const queue: number[] = [];
    for (const s of starts) {
      if (s === goal) return true;
      visited.add(s);
      queue.push(s);
    }
    while (queue.length > 0) {
      const current = queue.shift()!;
      const neighbors = adjacency.get(current);
      if (!neighbors) continue;
      for (const next of neighbors) {
        if (next === goal) return true;
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    return false;
  };

  const violations: Violation[] = [];
  const reportedLines = new Set<number>();
  for (const unit of units) {
    for (const tc of unit.timeoutCalls) {
      if (tc.targets.size === 0 || reportedLines.has(tc.line)) continue;
      if (canReach(tc.targets, unit.id)) {
        reportedLines.add(tc.line);
        violations.push({
          file,
          line: tc.line,
          kind: "unapproved self-rescheduling setTimeout loop",
          snippet: (rawLines[tc.line - 1] ?? "").trim(),
        });
      }
    }
  }

  violations.sort((a, b) => a.line - b.line);
  return violations;
}

export function scanSourceForViolations(file: string, rawSource: string): Violation[] {
  const violations: Violation[] = [];
  const cleaned = stripCommentsPreservingLines(rawSource);
  const rawLines = rawSource.split("\n");

  const checkPattern = (
    pattern: RegExp,
    kind: string,
    isAllowed: boolean,
  ) => {
    if (isAllowed) return;
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(cleaned)) !== null) {
      const line = lineNumberAt(cleaned, match.index);
      violations.push({
        file,
        line,
        kind,
        snippet: (rawLines[line - 1] ?? "").trim(),
      });
    }
  };

  checkPattern(
    /(?:from\s+["']node-cron["']|require\(\s*["']node-cron["']\s*\)|\bcron\.(?:schedule|createTask)\s*\()/g,
    "direct node-cron usage",
    CRON_ALLOWLIST.has(file),
  );

  checkPattern(
    /\bsetInterval\s*\(/g,
    "unapproved setInterval loop",
    INTERVAL_ALLOWLIST.has(file),
  );

  checkPattern(
    /(?:\bsetImmediate\s*\(\s*async\b|\bvoid\s*\(\s*async\b)/g,
    "unapproved detached async launch",
    DETACHED_ASYNC_ALLOWLIST.has(file),
  );

  if (
    !SELF_RESCHEDULING_TIMEOUT_ALLOWLIST.has(file) &&
    /\bsetTimeout\b/.test(cleaned)
  ) {
    violations.push(
      ...findSelfReschedulingTimeoutViolations(file, rawSource, rawLines),
    );
  }

  return violations;
}

function main(): void {
  const files = listCandidateFiles();
  const violations: Violation[] = [];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    violations.push(...scanSourceForViolations(file, source));
  }

  if (violations.length === 0) {
    console.log(
      `[check-async-task-harness] OK — detached background launches, intervals, self-rescheduling timeouts, and cron scheduling go through the async-task harness (${files.length} server files scanned).`,
    );
    process.exit(0);
  }

  console.error(
    `[check-async-task-harness] FAILED — ${violations.length} violation(s) found:\n`,
  );
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} — ${v.kind}`);
    console.error(`    ${v.snippet}`);
  }
  console.error(
    `\nHow to fix:\n` +
      `  • For detached background tasks, use startAsyncTask(...) or runAsyncTask(...) from server/services/async-tasks.\n` +
      `  • For recurring scheduled work, register a cron plugin under server/plugins/system/cron/.\n` +
      `  • For genuine low-level infrastructure timers (heartbeats, cache watchers, keepalives), document and add the file to the allowlist in scripts/dev/check-async-task-harness.ts.\n`,
  );
  process.exit(1);
}

const isDirectExecution =
  process.argv[1]?.endsWith("check-async-task-harness.ts") ||
  process.argv[1]?.endsWith("check-async-task-harness.js");
if (isDirectExecution) {
  main();
}
