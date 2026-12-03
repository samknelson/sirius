// Load shared mocks before the plugin.
import { dependentAgePluginChecks } from "../../../../tests/wizards/fixtures/enrollment-dependent-age";
import { openEnrollmentEnrollmentPlugin } from "../../server/plugins/wizards/plugins/open-enrollment-enrollment";

dependentAgePluginChecks([openEnrollmentEnrollmentPlugin]);
