import type { ComponentDefinition } from "./components";

export interface MissingDependency {
  componentId: string;
  componentName: string;
  reason: "disabled" | "tables-missing";
  missingTables: string[];
}

/** Shared by lifecycle refusal and the offline report; no boot or storage imports. */
export async function checkDeclaredDependencies(
  component: ComponentDefinition,
  getComponent: (id: string) => ComponentDefinition | undefined,
  isEnabled: (id: string) => boolean,
  tableExists: (name: string) => Promise<boolean>,
): Promise<MissingDependency[]> {
  const missing: MissingDependency[] = [];
  for (const id of component.dependsOnComponents ?? []) {
    const provider = getComponent(id);
    if (!isEnabled(id)) {
      missing.push({ componentId: id, componentName: provider?.name ?? id, reason: "disabled", missingTables: [] });
      continue;
    }
    const missingTables: string[] = [];
    for (const name of provider?.schemaManifest?.tables ?? []) {
      if (!(await tableExists(name))) missingTables.push(name);
    }
    if (missingTables.length) missing.push({
      componentId: id, componentName: provider?.name ?? id, reason: "tables-missing", missingTables,
    });
  }
  return missing;
}
