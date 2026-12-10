import { alterHooks } from "../../../shared/alter";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { benefitsWorkflowHelp, dependentAgeHelp, electionGuidedEnrollmentHelp } from "./help/system/benefits-workflows";
import { trustBenefitColorOptionsHelp, trustBenefitColorSelectionHelp } from "./help/system/trust-benefit-colors";
import { benefitHostGuidance } from "./help/system/host-guidance";
import { electionOnlyOneReportHelp } from "./help/system/election-only-one-report";
import { benefitPolicyHelp } from "./help/system/benefit-policy-configuration";

export function registerBenefitHelp(): void {
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "trust-benefits.host-guidance", component: "trust.benefits", priority: 10, metadata: {},
    description: "Explain benefit controls within their existing host guides",
    alter: entries => entries.map(entry => {
      if (entry.id === benefitPolicyHelp.id) return benefitPolicyHelp;
      if (entry.id === "system:rich-editor-formatting") return {
        ...entry, paths: [...entry.paths, "/trust-benefits/%/edit"],
      };
      const fragments = benefitHostGuidance[entry.id];
      if (!fragments || !entry.details) return entry;
      let details = entry.details;
      for (const [marker, text] of Object.entries(fragments)) details = details.replace(marker, text + marker);
      return {
        ...entry, details,
        ...(entry.id === "system:eligibility-plugin-configuration" ? {
          summary: "Configure scoped eligibility checks and review which records they apply to before enabling rules used by benefits or dispatch decisions.",
          paths: [...entry.paths, "/admin/plugin-configs/trust-eligibility", "/policies/%/eligibility"],
        } : {}),
      };
    }),
  });
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "trust-benefits.help", component: "trust.benefits", priority: 0, metadata: {},
    description: "Contribute benefit coverage, eligibility, enrollment and color guidance",
    alter: entries => [...entries, ...benefitsWorkflowHelp, trustBenefitColorSelectionHelp, trustBenefitColorOptionsHelp, electionOnlyOneReportHelp],
  });
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "trust-benefits.election-guidance", component: "trust.benefits", priority: 10, metadata: {},
    description: "Explain guided benefit enrollment only while its owner is available",
    alter: entries => entries.map(entry => !["system:elections-current", "system:enrollment-review"].includes(entry.id) ? entry : ({
      ...entry,
      details: entry.details
        ?.replace("<!-- trust-benefits-guided-enrollment -->", electionGuidedEnrollmentHelp)
        .replace("<!-- trust-benefits-dependent-age -->", dependentAgeHelp),
    })),
  });
}
