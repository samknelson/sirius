import { getComponentById } from "@shared/components";
import { isComponentEnabledSync } from "./cache";

/**
 * An explicitly optional integration may inspect a discovered storage contract.
 * Required dependencies must still be declared, never routed through this helper.
 */
export function optionalComponentStorage<T>(
  storage: object,
  componentId: string,
  namespace: string,
  accepts: (value: unknown) => value is T,
  options?: { includeDisabled?: boolean },
): T | undefined {
  if (!getComponentById(componentId)) return undefined;
  if (!options?.includeDisabled && !isComponentEnabledSync(componentId)) return undefined;
  const value: unknown = Reflect.get(storage, namespace);
  if (!accepts(value)) {
    throw new Error(`Component '${componentId}' has an invalid '${namespace}' storage integration contract`);
  }
  return value;
}
