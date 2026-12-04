import { beforeAll } from "vitest";
import { alterHooks } from "@shared/alter";
import { registerCoverageSourceClassification } from "../../server/coverage-source-classification";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-kaiser";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-healthnet";
import { describeProviderConformance } from "../../../trust.providers.edi/tests/edi/fixtures/conformance";
import { registeredEdiPlugins } from "../../../trust.providers.edi/tests/edi/fixtures/harness";
import { BAO_LEGACY_LAYOUTS } from "./fixtures/legacy-layouts";

beforeAll(() => {
  registerCoverageSourceClassification();
  alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
});

describeProviderConformance(
  registeredEdiPlugins().filter(plugin => Object.hasOwn(BAO_LEGACY_LAYOUTS, plugin.id)),
  BAO_LEGACY_LAYOUTS,
);
