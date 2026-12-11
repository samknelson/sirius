import { describe, expect, it } from "vitest";

// Register every wizard kind loaded by the application before comparing the
// server declarations with the browser's real resolution registry.
import "../../server/plugins/wizards";
import "../../server/generated/component-server-modules";

import { wizardPluginRegistry } from "../../server/plugins/wizards/registry";
import { wizardComponentRegistry } from "../../client/src/plugins/wizards/registry";

describe("wizard step browser component registrations", () => {
  it("registers a browser component for every component-backed server wizard step", () => {
    const missing: string[] = [];

    for (const plugin of wizardPluginRegistry.list()) {
      for (const step of plugin.steps) {
        if (!step.component) continue;
        const componentId = `${plugin.id}:${step.component}`;
        if (!wizardComponentRegistry.has(componentId)) {
          missing.push(`${componentId} (step "${step.id}")`);
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
