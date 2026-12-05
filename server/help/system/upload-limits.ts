import type { SystemHelpEntry } from "./index";

export const uploadLimitsHelp: SystemHelpEntry = {
  id: "system:upload-limits",
  paths: [
    "/wizards/%", "/workers/%/files", "/employers/%/files",
    "/trust/provider/%/files", "/admin/file-browser", "/admin/file-browser/%",
    "/config/entity-files",
  ],
  summary: "Upload one file at a time while signed in; size, time, and shared capacity limits protect other users.",
  details: `
    <h3>Purpose</h3>
    <p>Keep file transfers within the site's shared upload capacity.</p>
    <h3>Before you start</h3>
    <p>Sign in and confirm you have access to the destination. Existing file-type, component, and filesystem requirements still apply.</p>
    <h3>How to upload</h3>
    <ol><li>Select one file and complete the form.</li><li>Wait for the result before starting another upload.</li></ol>
    <h3>Limitations and common problems</h3>
    <p>File ceilings remain 50 MiB for ordinary attachments, 100 MiB in the administrative file browser, 20 MiB for signature documents, 5 MiB for contact exports, and 500 MiB for wizard uploads. A specific workflow can impose a smaller limit.</p>
    <p>Spreadsheet imports have a smaller parsing limit: CSV, XLS and XLSX files must be at most 16 MiB, with at most 50,000 data rows plus a header, 256 columns, 32 worksheets, and one million grid cells across worksheets. Only the first worksheet is imported. Expanded XLSX contents must fit within 64 MiB overall and 16 MiB per archive entry; highly compressed files, very large text cells, and unsupported archive formats are refused. Parsing stops after ten seconds. Split a file that exceeds these limits, keeping its header in each part, then review the column mapping and identifiers before processing. Do not retry a processing action until you have checked its saved results.</p>
    <p>At most two spreadsheets can be parsed at once per application process. A busy message means wait and retry; it does not change existing imported records. Parsing failures do not approve the file for processing. Earlier saved uploads must meet the same limits when read again.</p>
    <p>Uploads allow at most 16 text fields of 64 KiB each. Ordinary uploads must finish transferring within two minutes; wizard uploads allow up to ten minutes. Your deployment's HTTP server or proxy may impose a shorter deadline. A size or multipart-limit error requires a smaller file or form. A timeout requires a faster connection or smaller file.</p>
    <p>Saving wizard settings or submitting a wizard step uses a separate form limit of 50 MiB for the complete request, including JSON formatting. These forms must finish transferring within two minutes. Compressed requests are not accepted. A form size error is not the same as the file upload ceiling above.</p>
    <p>Shared capacity may refuse an upload even below its file ceiling. Each signed-in account can start up to 20 uploads per minute and have two active uploads; the server also limits total active uploads and reserved memory. If capacity or the rate limit is reached, wait one minute and retry. Check the destination before retrying an upload whose result was interrupted.</p>`,
};
