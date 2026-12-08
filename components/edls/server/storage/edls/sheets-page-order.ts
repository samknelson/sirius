import { asc, desc } from "drizzle-orm";
import { edlsSheets } from "@shared/schema";

export function getEdlsSheetsPageOrder() {
  // Sort newest dates first, then by job number (title) ascending,
  // with a unique final key so tied rows cannot move between page requests.
  return [desc(edlsSheets.ymd), asc(edlsSheets.title), desc(edlsSheets.id)];
}