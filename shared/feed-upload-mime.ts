/**
 * MIME types a feed wizard's Upload step accepts (CSV and Excel). The S1 file
 * loader uses the same list to decide whether a migrated employer upload's
 * file can be set as the wizard's upload.
 */
export const FEED_UPLOAD_MIME_TYPES: readonly string[] = [
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];
