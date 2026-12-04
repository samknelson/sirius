import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoMaskModeHelp: SystemHelpEntry = {
  id: "system:bao-mask-mode",
  paths: ["/mask-mode", "/config/components"],
  summary: "BAO Mask Mode hides structured case identities, not case narratives, notes, letters, downloads, or underlying data.",
  details: `
    <h3>Purpose</h3><p>Understand BAO case-specific screen masking alongside the general Mask Mode guidance.</p>
    <h3>Before you start</h3><p>BAO and Mask Mode must be enabled. Confirm the screen-only ON indicator before relying on masking for a screen recording; ordinary permissions still control access and actions.</p>
    <h3>Results and status meanings</h3><p>Structured identities include COBRA Covered Person and Subscriber names, person-bearing COBRA case titles, and worker names on BAO case lists and headings. Employer and provider organization names are not masked.</p>
    <h3>Limitations and common problems</h3><p>Case narratives, notes and letters remain unchanged, even when they name a worker. Mask Mode is not de-identification or a security boundary: original API values, downloads, browser storage, and external links are outside its screen-only claim. Review every screen and the complete recording before sharing.</p>`,
};
