import type { SystemHelpEntry } from "../../../../../server/help/system";

export const ediPrerequisitesHelp: SystemHelpEntry = {
  id: "system:provider-edi-prerequisites",
  paths: ["/config/components", "/trust/provider-edi"],
  summary: "Provider Data Interchange requires Trust Providers to be enabled, alongside its other prerequisites, even when provider data is retained.",
  details: `
    <h3>Purpose</h3>
    <p>Keep Provider Data Interchange available with its required provider records.</p>
    <h3>Before you start</h3>
    <p>You need admin access to change settings on <strong>Components</strong>.
    Enable <strong>Trust Providers</strong> before <strong>Provider Data Interchange</strong>,
    along with SFTP Client, Worker Relations, and Trust Benefits.</p>
    <h3>How to use this page</h3>
    <ol>
      <li>On Components, enable the prerequisites reported for Provider Data Interchange first.</li>
      <li>Enable Provider Data Interchange once its prerequisites are ready.</li>
      <li>To turn off Trust Providers, first disable Provider Data Interchange and any
      other enabled dependents. If BAO Customization is enabled, disable it before
      Provider Data Interchange.</li>
    </ol>
    <h3>Results and status meanings</h3>
    <p>Keeping a disabled component's data does not satisfy the prerequisite or
    bypass the disable refusal. Components are not automatically enabled or
    disabled together. This requirement does not change EDI membership selection:
    the provider field remains a label, not a filter for members.</p>
    <h3>Limitations and common problems</h3>
    <p>Before upgrading an existing installation, enable Trust Providers if
    Provider Data Interchange is enabled. Saved settings with EDI enabled and
    Trust Providers disabled refuse application startup. Correct the settings
    before upgrading; if the application is already blocked, restore a working
    release to enable Trust Providers or explicitly disable EDI and its dependents,
    then retry the upgrade. Disabled EDI does not add this startup requirement.</p>
  `,
};
