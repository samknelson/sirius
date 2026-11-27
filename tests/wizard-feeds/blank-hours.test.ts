import { describe, expect, it } from "vitest";
import { defaultBlankHours } from "../../server/plugins/wizards/engine/blank-hours";
const blankValues = [undefined, null, "", " ", " \t\r\n ", "-", "  - \t"];
describe("blank hours default", () => {
  it.each(blankValues)("treats a blank cell (%j) as zero", value => {
    expect(defaultBlankHours(value)).toBe(0);
  });
  it.each([0, 8, 7.5, -2, "0", " 8.5 ", "-2", "--", "abc", "N/A", false])("preserves nonblank data (%j) for ordinary validation", value => {
    expect(defaultBlankHours(value)).toBe(value);
  });
});
