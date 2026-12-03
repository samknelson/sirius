import { Download } from "lucide-react";
import { format } from "@/lib/date-format";

/** A wizard file row as returned by GET /api/wizards/:id/files. */
export interface HistoricalUploadFile {
  id: string;
  fileName: string;
  size: number;
  uploadedAt: string;
  metadata?: { s1?: { sourceBundle?: string } } | null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Read-only list of the S1 files migrated onto a historical employer upload.
 * The feed's own file is its current file; files S1 logged as replaced on the
 * feed are prior files. View and download only: no upload, rename or delete.
 */
export function HistoricalUploadFiles({ files, isLoading, isError }: {
  files: HistoricalUploadFile[];
  isLoading: boolean;
  isError: boolean;
}) {
  return (
    <section aria-labelledby="historical-upload-files" className="space-y-2" data-testid="historical-upload-files">
      <h3 id="historical-upload-files" className="font-medium">Files</h3>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading files…</p>
      ) : isError ? (
        <p role="alert" className="text-sm text-destructive">Files could not be loaded. Refresh to try again.</p>
      ) : files.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="historical-upload-files-empty">
          No file was migrated for this upload. It may be missing in S1.
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1 pr-2 font-normal">Name</th>
              <th className="py-1 pr-2 font-normal">Type</th>
              <th className="py-1 pr-2 font-normal">S1 upload date</th>
              <th className="py-1 pr-2 font-normal">Size</th>
              <th className="py-1 font-normal"><span className="sr-only">Download</span></th>
            </tr>
          </thead>
          <tbody>
            {files.map((file) => (
              <tr key={file.id} className="border-t border-border" data-testid={`historical-upload-file-${file.id}`}>
                <td className="py-2 pr-2 break-all">{file.fileName}</td>
                <td className="py-2 pr-2">{file.metadata?.s1?.sourceBundle === "sirius_feed" ? "Current file" : "Prior file"}</td>
                <td className="py-2 pr-2">{format(new Date(file.uploadedAt), "PPP p")}</td>
                <td className="py-2 pr-2">{formatSize(file.size)}</td>
                <td className="py-2">
                  <a href={`/api/files/${file.id}/download`} className="inline-flex items-center gap-1 text-primary hover:underline"
                    data-testid={`link-download-historical-file-${file.id}`}>
                    <Download className="h-4 w-4" aria-hidden="true" />Download
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
