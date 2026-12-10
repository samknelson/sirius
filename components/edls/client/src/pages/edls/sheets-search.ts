import { calendarDateSchema } from "@shared/calendar-date";
import { addDaysYmd, getTodayYmd } from "@shared/utils/date";

export type DateFilterType = "all" | "today" | "tomorrow" | "day2" | "day3" | "day4" | "day5" | "day6" | "other" | "range";

export interface SheetSearch {
  dateFilter: DateFilterType;
  dateFrom?: string;
  dateTo?: string;
  status?: string;
  jobGroupId?: string;
  showStatusId?: string;
  departmentId?: string;
  supervisorId?: string;
  title?: string;
  page: number;
}

const dateModes = ["all", "today", "tomorrow", "day2", "day3", "day4", "day5", "day6", "other", "range"];
const searchKeys = ["dateFilter", "dateFrom", "dateTo", "status", "jobGroupId", "showStatusId", "departmentId", "supervisorId", "title", "page"];

export function validateSheetSearch(value: SheetSearch): string | undefined {
  if ([value.dateFrom, value.dateTo].some(date => date !== undefined && !calendarDateSchema.safeParse(date).success)) {
    return "Enter valid calendar dates.";
  }
  if (value.dateFilter !== "all" && !value.dateFrom && !value.dateTo) return "Select a date before searching.";
  if (value.dateFilter === "other" && (!value.dateFrom || value.dateFrom !== value.dateTo)) {
    return "Select one date before searching.";
  }
  if (value.dateFrom && value.dateTo && value.dateFrom > value.dateTo) return "The From date must not be after the To date.";
}

export function readSheetSearch(search: string, today = getTodayYmd()): { value: SheetSearch; error?: string } {
  const params = new URLSearchParams(search);
  const rawMode = params.get("dateFilter");
  const mode = rawMode ?? (params.has("dateFrom") || params.has("dateTo") ? "range" : "today");
  const hasBounds = params.has("dateFrom") || params.has("dateTo");
  const offset = mode === "tomorrow" ? 1 : /^day[2-6]$/.test(mode) ? Number(mode.slice(3)) : 0;
  const date = addDaysYmd(today, offset);
  const value: SheetSearch = {
    dateFilter: dateModes.includes(mode) ? mode as DateFilterType : "today",
    dateFrom: mode === "all" ? undefined : params.get("dateFrom") || (!hasBounds && mode !== "range" && mode !== "other" ? date : undefined),
    dateTo: mode === "all" ? undefined : params.get("dateTo") || (!hasBounds && mode !== "range" && mode !== "other" ? date : undefined),
    page: 0,
  };
  const rawPage = params.get("page") ?? "0";
  if (/^\d+$/.test(rawPage) && Number.isSafeInteger(Number(rawPage))) value.page = Number(rawPage);
  for (const key of ["status", "jobGroupId", "showStatusId", "departmentId", "supervisorId", "title"] as const) {
    const text = params.get(key)?.trim();
    if (text && text !== "all") value[key] = text;
  }
  let error = !dateModes.includes(mode) ? "Unknown date filter. Select a date filter and search again." : validateSheetSearch(value);
  if (value.status && !["draft", "request", "lock", "reserved", "trash"].includes(value.status)) {
    error = "Unknown sheet status. Select a status and search again.";
  }
  // A saved relative shortcut keeps its concrete date, not its old label.
  if (!["all", "range", "other"].includes(value.dateFilter) &&
      (value.dateFrom !== date || value.dateTo !== date)) {
    value.dateFilter = value.dateFrom === value.dateTo ? "other" : "range";
  }
  return { value, error };
}

export function writeSheetSearch(value: SheetSearch, search: string): string {
  const params = new URLSearchParams(search);
  // The removed Facility filter must never survive as an invisible restriction.
  for (const key of [...searchKeys, "facilityId", "limit"]) params.delete(key);
  params.set("dateFilter", value.dateFilter);
  for (const key of searchKeys.filter(key => key !== "dateFilter") as Array<Exclude<keyof SheetSearch, "dateFilter">>) {
    const entry = value[key];
    if (entry !== undefined && entry !== "") params.set(key, String(entry));
  }
  return params.toString();
}

/** Calendar widgets need local fields, not new Date("YYYY-MM-DD")'s UTC instant. */
export function sheetCalendarDate(value?: string): Date | undefined {
  if (!value || !calendarDateSchema.safeParse(value).success) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date();
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  return date;
}
