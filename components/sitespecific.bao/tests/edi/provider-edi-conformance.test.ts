import { beforeAll } from "vitest";
import { alterHooks } from "@shared/alter";
import { registerCoverageSourceClassification } from "../../server/coverage-source-classification";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-kaiser";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-healthnet";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-liberty";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-omada";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-bao-progyny";
import { describeProviderConformance } from "../../../trust.providers.edi/tests/edi/fixtures/conformance";
import { registeredEdiPlugins } from "../../../trust.providers.edi/tests/edi/fixtures/harness";
import { BAO_ADDRESS_CONTRACTS, BAO_LEGACY_CSV_LAYOUTS, BAO_LEGACY_LAYOUTS } from "./fixtures/legacy-layouts";

beforeAll(() => {
  registerCoverageSourceClassification();
  alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
});

describeProviderConformance(
  registeredEdiPlugins().filter(plugin => plugin.id.startsWith("sitespecific-bao-")),
  BAO_LEGACY_LAYOUTS,
  BAO_LEGACY_CSV_LAYOUTS,
  BAO_ADDRESS_CONTRACTS,
);
