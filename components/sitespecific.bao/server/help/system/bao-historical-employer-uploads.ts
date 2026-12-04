import type { SystemHelpEntry } from "../../../../../server/help/system";

export const baoHistoricalEmployerUploadsHelp: SystemHelpEntry = {
  id: "system:bao-historical-employer-uploads",
  paths: ["/employers/%/wizards", "/wizards/%"],
  summary: "Historical S1 employer uploads show retained read-only evidence and any migrated files, not runnable processing steps.",
  details: `
    <h3>Purpose</h3><p>Historical S1 uploads are read-only records labeled <strong>Historical</strong>; an S1 corrections upload is also labeled <strong>Correction</strong> and is a separate record from the original upload for that month. This guidance applies only to those historical records.</p>
    <h3>Before you start</h3><p>BAO and access to the historical record and its employer are required. Open an existing upload to view and download its migrated S1 files.</p>
    <h3>How to use this page</h3><p>A <strong>Historical employer upload</strong> shows the source upload ID, original type/status, and reporting period instead of runnable steps. Complete in S1 maps to completed; draft stays draft. The <strong>Files</strong> section lists each migrated S1 file with its name, type (<strong>Current file</strong>, or <strong>Prior file</strong> for a file S1 recorded as replaced), S1 upload date and size, with a <strong>Download</strong> link.</p>
    <h3>Results and status meanings</h3><p>"No file was migrated for this upload. It may be missing in S1." means no file was attached; a missing file does not change the recorded status. No completed S2 steps or processing results are implied, and a conflicting saved Post flag is shown rather than hidden.</p>
    <h3>Limitations and common problems</h3><p>These records and their files cannot be edited, renamed, deleted, resumed, processed, or rerun, and no files can be added. This limitation applies even when their recorded status is draft or completed; the ordinary upload processing and correction instructions do not apply to them.</p>`,
};
