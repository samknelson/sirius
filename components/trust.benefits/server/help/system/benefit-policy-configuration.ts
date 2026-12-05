import type { SystemHelpEntry } from "../../../../../server/help/system";

/** Replaces the retained policy-only fallback while Benefits is available. */
export const benefitPolicyHelp: SystemHelpEntry = {
  id: "system:benefit-policy-configuration",
  paths: ["/trust-benefits", "/trust-benefits/add", "/trust-benefits/%", "/policies/%", "/policies/%/edit", "/policies/%/benefits", "/config/policies", "/config/default-policy"],
  summary: "Maintain benefits and policy membership, checking assignment dates and eligibility rules before changes affect later coverage evaluation.",
  details: `
      <h3>Purpose</h3><p>Define benefit records, their policy membership, and the default policy used by the application.</p>
      <h3>Before you start</h3><p>Benefit and policy editing have separate staff or administrator checks. Default policy changes require administrator access. Check existing employer policy history and the intended benefit type.</p>
      <h3>How to use this page</h3><ol><li>Review the existing benefit or policy before adding another.</li><li>Check active dates, linked benefits, and applicable eligibility configuration.</li><li>Review who receives a changed default before saving it.</li><li>Use the relevant worker scan preview to assess later coverage effects.</li></ol>
      <h3>Limitations and common problems</h3><p>A policy assignment is not an election or coverage grant. Changing a default or benefit definition does not prove existing recorded coverage has been recalculated. Resolve missing policy or benefit links rather than treating empty eligibility as a positive decision.</p>`,
};
