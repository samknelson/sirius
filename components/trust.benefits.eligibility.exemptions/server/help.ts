import type { SystemHelpEntry } from "../../../server/help/system";

export const exemptionsHelp: SystemHelpEntry = {
  id: "system:benefit-exemptions",
  paths: ["/workers/%/benefits/exemptions"],
  summary: "Review dated eligibility exemptions and their source before adding or changing exceptions to the worker's benefit rules.",
  details: `
      <h3>Purpose</h3><p>Review exceptions used by eligibility checks and the recorded source of each exception.</p>
      <h3>Before you start</h3><p>This staff tab requires Trust Benefits and Eligibility Exemptions. An exemption is not itself an election or a benefit record. Check the source, benefit scope, and dates before changing it.</p>
      <h3>How to use this page</h3><ol><li>Review existing exemptions and their source labels.</li><li>Use the available editor only for changes you are authorized to make.</li><li>Check the affected coverage period and preview the relevant benefit scan after correcting evidence.</li></ol>
      <h3>Limitations and common problems</h3><p>Do not replace another workflow's recorded outcome with an unrelated manual exception. Saving an exemption does not prove that all other eligibility conditions pass or that queued scans have finished.</p>`,
};
