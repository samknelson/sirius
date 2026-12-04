import "./fixtures/coverage-classification";
import { describeProviderConformance } from "./fixtures/conformance";
import { LEGACY_CSV_LAYOUTS, LEGACY_LAYOUTS } from "./fixtures/legacy-layouts";
import { registeredEdiPlugins } from "./fixtures/harness";

describeProviderConformance(registeredEdiPlugins(), LEGACY_LAYOUTS, LEGACY_CSV_LAYOUTS);
