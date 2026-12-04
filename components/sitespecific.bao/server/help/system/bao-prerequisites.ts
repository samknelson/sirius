import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoPrerequisitesHelp: SystemHelpEntry = {
  id: "system:bao-component-prerequisites",
  paths: ["/config/components"],
  summary: "BAO Customization requires Facilities and Trust Elections to be enabled, in addition to its other component prerequisites.",
  details: `
    <h3>Before you start</h3>
    <p>Enable Facilities and Trust Elections before enabling BAO Customization.
    BAO uses facility records for service-area eligibility and elections for
    enrollment, coverage, and billing. These are required features, not optional
    integrations with saved data.</p>
    <h3>How to use this page</h3>
    <p>Resolve all prerequisites reported by the Components page before enabling
    BAO. A prerequisite with missing tables must be successfully enabled and its
    schema made ready first. BAO does not automatically enable prerequisites or
    change saved component settings.</p>
    <p>Before upgrading an existing BAO installation, make sure these
    prerequisites are enabled. Startup refuses an already-enabled BAO
    configuration if Facilities or Trust Elections is not ready.</p>
    <h3>Limitations and common problems</h3>
    <p>Keeping a disabled component's tables and records does not satisfy BAO's
    requirements. Never-enabled components without tables are also unavailable.
    Missing component source must be restored before building with BAO.
    To disable Facilities or Trust Elections, first disable BAO and any other
    enabled components that depend on them. Retaining data does not bypass this
    restriction.</p>
  `,
};
