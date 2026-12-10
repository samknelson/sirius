import type { ComponentDefinition } from "../../../shared/components";
import { checkDeclaredDependencies, type MissingDependency } from "../../../shared/component-prerequisites";

export interface PrerequisiteReport {
  ready: boolean;
  enabledCount: number;
  issues: {
    componentId: string;
    componentName: string;
    enabled: boolean;
    missingTables: string[];
    missingDependencies: MissingDependency[];
  }[];
  /** All required components, including ready providers, in prerequisite-first order. */
  enableOrder: string[];
  /** Only affected enabled components, with dependents before prerequisites. */
  disableOrder: string[];
}

/**
 * Inspect one saved snapshot against the declarations shipped with the upgrade.
 * Never consult the runtime cache or initialize the application.
 */
export async function buildPrerequisiteReport(
  components: ComponentDefinition[],
  savedState: unknown,
  tables: ReadonlySet<string>,
): Promise<PrerequisiteReport> {
  if (savedState === null || typeof savedState !== "object" || Array.isArray(savedState) ||
      Object.values(savedState).some(value => typeof value !== "boolean")) {
    throw new Error("The components variable must be an object of boolean flags");
  }
  const state = savedState as Record<string, boolean>;
  const byId = new Map(components.map(component => [component.id, component]));
  const enabled = (id: string): boolean => {
    const component = byId.get(id);
    return !!component && (Object.hasOwn(state, id) ? state[id] : component.enabledByDefault);
  };
  const ordered: string[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function visit(id: string): void {
    if (visiting.has(id)) throw new Error(`Component dependency cycle at ${id}`);
    if (visited.has(id)) return;
    const component = byId.get(id);
    if (!component) throw new Error(`Unknown declared prerequisite: ${id}`);
    visiting.add(id);
    for (const dep of component.dependsOnComponents ?? []) visit(dep);
    visiting.delete(id);
    visited.add(id);
    ordered.push(id);
  }
  for (const component of components) if (enabled(component.id)) visit(component.id);

  const issues: PrerequisiteReport["issues"] = [];
  const affected = new Set<string>();
  for (const id of ordered) {
    const component = byId.get(id)!;
    const missingTables = (component.schemaManifest?.tables ?? []).filter(name => !tables.has(name));
    const missingDependencies = await checkDeclaredDependencies(
      component, dep => byId.get(dep), enabled, async name => tables.has(name),
    );
    if (!enabled(id) || missingTables.length || missingDependencies.length) {
      issues.push({ componentId: id, componentName: component.name, enabled: enabled(id), missingTables, missingDependencies });
      affected.add(id);
    }
    if (component.dependsOnComponents?.some(dep => affected.has(dep))) affected.add(id);
  }
  // Include prerequisites of affected components so operators see the full
  // enable order, not merely a flat list of currently broken edges.
  const repair = new Set<string>();
  function includeProviders(id: string): void {
    if (repair.has(id)) return;
    repair.add(id);
    for (const dep of byId.get(id)!.dependsOnComponents ?? []) includeProviders(dep);
  }
  for (const id of affected) includeProviders(id);
  return {
    ready: issues.length === 0,
    enabledCount: components.filter(component => enabled(component.id)).length,
    issues,
    enableOrder: ordered.filter(id => repair.has(id)),
    disableOrder: [...ordered].reverse().filter(id => affected.has(id) && enabled(id)),
  };
}

export function formatPrerequisiteReport(report: PrerequisiteReport): string {
  const lines = [
    "Pre-upgrade saved prerequisite report (read-only)",
    `Result: ${report.ready ? "READY" : "BLOCKED"} — ${report.enabledCount} enabled components checked`,
    "Scope: saved settings and declared table presence against this checkout's declarations.",
    "Not a source-omission preview, schema drift check, or guarantee that an upgrade will succeed.",
  ];
  for (const issue of report.issues) {
    lines.push(`\n${issue.componentName} (${issue.componentId}): ${issue.enabled ? "enabled" : "DISABLED prerequisite"}`);
    if (issue.missingTables.length) lines.push(`  Missing declared tables: ${issue.missingTables.join(", ")}`);
    for (const dep of issue.missingDependencies) lines.push(
      `  Requires ${dep.componentName} (${dep.componentId}): ${dep.reason === "disabled" ? "DISABLED (retained tables do not make it available)" : `missing tables: ${dep.missingTables.join(", ")}`}`,
    );
  }
  if (!report.ready) lines.push(
    `\nEnable/repair reference order (prerequisites first; includes already-ready providers):\n  ${report.enableOrder.join(" -> ")}`,
    `Alternative disable order (affected enabled dependents first):\n  ${report.disableOrder.join(" -> ")}`,
    "Enable required providers before installing the upgrade, or explicitly disable the affected dependents first.",
    "Missing tables require the supported component schema/migration procedure; a saved enabled flag alone is not a repair.",
    "Disabling is explicit, never automatic; choose retention deliberately. Re-run this report after any changes.",
  );
  lines.push("\nNo settings, schema, migrations, or queued work were changed.");
  return lines.join("\n");
}
