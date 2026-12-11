import { describe, expect, it } from "vitest";
import { contributions } from "../../client/src/contributions";
import { reportTrustCoverageConflictsPlugin } from "../../server/plugins/wizards/plugins/report-trust-coverage-conflicts";
import { trustProviderEdiWizardPlugin } from "../../server/plugins/wizards/plugins/trust-provider-edi";

const serverWizardPlugins = [
  trustProviderEdiWizardPlugin,
  reportTrustCoverageConflictsPlugin,
];

describe("EDI wizard step browser registrations", () => {
  it("registers a browser component for every component-backed server step", () => {
    const browserSteps = contributions.pluginViews?.wizardSteps ?? {};
    const missing = serverWizardPlugins.flatMap((plugin) =>
      plugin.steps.flatMap((step) => {
        if (!step.component) return [];
        const componentId = `${plugin.id}:${step.component}`;
        return Object.hasOwn(browserSteps, componentId)
          ? []
          : [`${componentId} (step "${step.id}")`];
      }),
    );

    expect(missing).toEqual([]);
  });
});
