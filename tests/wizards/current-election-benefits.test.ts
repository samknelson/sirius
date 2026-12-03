// Load shared mocks before the plugin.
import { currentElectionBenefitsChecks } from "./fixtures/current-election-benefits";
import { benefitElectionEnrollmentPlugin } from "../../server/plugins/wizards/plugins/benefit-election-enrollment";

currentElectionBenefitsChecks("First-time Enrollment", benefitElectionEnrollmentPlugin);
