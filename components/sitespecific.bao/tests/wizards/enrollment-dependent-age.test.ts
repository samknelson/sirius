// Load shared mocks before the plugin.
import { dependentAgePluginChecks } from "../../../trust.benefits/tests/wizards/fixtures/enrollment-dependent-age";
import { openEnrollmentEnrollmentPlugin } from "../../server/plugins/wizards/plugins/open-enrollment-enrollment";

dependentAgePluginChecks([openEnrollmentEnrollmentPlugin]);
