import { expect, it } from "vitest";
import { FeedWizard, type FeedField } from "../../server/plugins/wizards/engine/feed";

class NonAddressHarness extends FeedWizard {
  name = "non-address";
  displayName = "Non-address";
  description = "Protects unrelated field behavior";
  getFields(): FeedField[] {
    return [{ id: "firstName", name: "First Name", type: "string", required: true }];
  }
}

it("does not change whitespace handling for required non-address fields", async () => {
  expect(await new NonAddressHarness().validateRow({ firstName: " \t\n\u00a0" }, 0, "create")).toEqual([]);
});
