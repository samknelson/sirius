import { format } from "date-fns";

/**
 * A moment as the naive "yyyy-MM-dd HH:mm:ss.SSS" wall clock of the server's
 * configured time zone, the form stored in monitor_polls.timestamp.
 */
export const serverTimestamp = (moment: Date = new Date()): string => format(moment, "yyyy-MM-dd HH:mm:ss.SSS");

/** The moment a stored server wall clock names, as an ISO string any browser reads the same. Server only. */
export const serverInstant = (wallClock: string): string => new Date(wallClock.replace(" ", "T")).toISOString();
