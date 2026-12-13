import type { JsonSchema } from "@shared/json-schema-form";

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const MONTH_ONE_OF_OPTIONS: JsonSchema[] = MONTH_NAMES.map(
  (title, index) => ({
    const: index + 1,
    title,
  }),
);

/**
 * Return the previous calendar month (current month minus 1) in the server's
 * configured site timezone, rolling January back to December of the previous
 * year.
 */
export function getPreviousCalendarMonth(
  now: Date = new Date(),
): { year: number; month: number } {
  const month = now.getMonth(); // 0..11; for Feb..Dec this equals previous month (1..11)
  if (month === 0) {
    return { year: now.getFullYear() - 1, month: 12 };
  }
  return { year: now.getFullYear(), month };
}

export interface MonthlyLaunchSchemaOptions {
  yearTitle?: string;
  monthTitle?: string;
  yearDescription?: string;
  monthDescription?: string;
  extraRequired?: string[];
  extraProperties?: Record<string, JsonSchema>;
  now?: Date;
}

/**
 * Build a dynamic JSON Schema for monthly employer wizards with readable
 * `oneOf` month titles and defaults prefilled to the previous calendar month.
 */
export function buildMonthlyLaunchSchema(
  options: MonthlyLaunchSchemaOptions = {},
): JsonSchema {
  const { year, month } = getPreviousCalendarMonth(options.now);
  return {
    type: "object",
    required: ["year", "month", ...(options.extraRequired ?? [])],
    properties: {
      year: {
        type: "integer",
        title: options.yearTitle ?? "Work Year",
        ...(options.yearDescription ? { description: options.yearDescription } : {}),
        minimum: 1900,
        maximum: 2100,
        default: year,
      },
      month: {
        type: "integer",
        title: options.monthTitle ?? "Work Month",
        ...(options.monthDescription ? { description: options.monthDescription } : {}),
        oneOf: MONTH_ONE_OF_OPTIONS,
        default: month,
      },
      ...(options.extraProperties ?? {}),
    },
  };
}
