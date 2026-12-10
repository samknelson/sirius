import { asc, desc } from "drizzle-orm";
import { edlsSheets } from "@shared/schema";

export function getEdlsSheetsPageOrder() {
  // The title is the job number. Keep dates newest-first within each job,
  // with a unique final key so tied rows cannot move between page requests.
  return [asc(edlsSheets.title), desc(edlsSheets.ymd), desc(edlsSheets.id)];
}