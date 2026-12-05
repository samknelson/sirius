import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoPrerequisitesHelp: SystemHelpEntry = {
  id: "system:bao-component-prerequisites",
  paths: ["/config/components"],
  summary: "BAO requires Facilities, Trust Elections, Trust Benefit Scan, and Eligibility Exemptions, in addition to its other component prerequisites.",
  details: `
    <h3>Before you start</h3>
    <p>Enable Facilities, Trust Elections, Trust Benefit Scan, and Eligibility Exemptions before enabling BAO Customization.
    BAO uses facility records for service-area eligibility and elections for
    enrollment, coverage, and billing. BAO also uses Benefit Scan for automatic
    rescans after industry changes and for scan status and coverage history.
    These are required features, not optional
    integrations with saved data. Eligibility Exemptions supplies the grants and
    source information used by appeal outcomes and exemption uploads. It must
    also be installed when building with BAO.</p>
    <h3>How to use this page</h3>
    <p>Resolve all prerequisites reported by the Components page before enabling
    BAO. A prerequisite with missing tables must be successfully enabled and its
    schema made ready first. BAO does not automatically enable prerequisites or
    change saved component settings.</p>
    <p>Before upgrading an existing BAO installation, make sure these
    prerequisites are enabled. Startup refuses an already-enabled BAO
    configuration if Facilities, Trust Elections, or Trust Benefit Scan is not ready,
    before BAO listeners start. Enable Benefit Scan before upgrading an existing
    BAO deployment; there is no scan-disabled BAO mode.</p>
    <h3>Limitations and common problems</h3>
    <p>Keeping a disabled component's tables and records does not satisfy BAO's
    requirements. Never-enabled components without tables are also unavailable.
    Missing component source must be restored before building with BAO.
    To disable Facilities, Trust Elections, Trust Benefit Scan, or Eligibility Exemptions, first disable BAO and any other
    enabled components that depend on them. Retaining data does not bypass this
    restriction. Components are not automatically disabled together. This
    prerequisite change does not clean up or replay queued scans.</p>
  `,
};
