import { describe, expect, it, vi } from "vitest";
import { DrizzleQueryError } from "drizzle-orm";

// Only the pure write-error mapper is exercised; do not initialize storage or
// the optional feature registries to test its business-specific messages.
vi.mock("../../server/storage", () => ({ storage: {} }));
vi.mock("../../server/services/entity-notes/registry", () => ({ getEntityNoteContext: vi.fn() }));
vi.mock("../../server/services/entity-files/registry", () => ({ getEntityFileContext: vi.fn() }));
vi.mock("../../server/modules/options-contributions", () => ({
  checkContributedOptionsDelete: vi.fn(), validateContributedOptionsData: vi.fn(),
}));
import { optionDbErrorMessage } from "../../server/modules/options-write-rules";

describe("database write messages", () => {
  it.each([
    [{ code: "23505", constraint: "options_sirius_id_unique" },
      "An item with this Sirius ID already exists. Sirius IDs must be unique."],
    [{ code: "23505", constraint: "options_name_unique" },
      "An item with this name already exists. Please choose a different value."],
    [{ code: "23505", constraint: "options_code_unique" },
      "An item with this code already exists. Please choose a different value."],
    [{ code: "23505", constraint: "other_unique" }, "An item with this value already exists"],
    [{ code: "23502", column: "display_name" }, "display name is required"],
    [{ code: "23502" }, "A required field is missing"],
    [{ code: "23503" }, "A referenced record does not exist"],
  ])("keeps the same friendly message for direct and wrapped %j errors", (diagnostics, message) => {
    const direct = Object.assign(new Error("driver message"), diagnostics);
    const wrapped = new DrizzleQueryError("query", ["params"], direct);
    expect(optionDbErrorMessage(direct)).toEqual({ status: 400, message });
    expect(optionDbErrorMessage({ cause: wrapped })).toEqual({ status: 400, message });
  });

  it("does not misclassify unrelated failures, or suppress their original messages", () => {
    const failure = new Error("application failure");
    expect(optionDbErrorMessage(failure)).toBeNull();
    expect(optionDbErrorMessage({ code: "23514" })).toBeNull();
    expect(failure.message).toBe("application failure");
  });
});
