// Load shared mocks before the plugin.
import { currentElectionBenefitsChecks } from "../../../trust.benefits/tests/wizards/fixtures/current-election-benefits";
import { openEnrollmentEnrollmentPlugin } from "../../server/plugins/wizards/plugins/open-enrollment-enrollment";

currentElectionBenefitsChecks("Open Enrollment", openEnrollmentEnrollmentPlugin);
