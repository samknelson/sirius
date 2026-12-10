import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { useFormContributions } from "@/lib/form-contributions";

function controller() {
  let form: ReturnType<typeof useFormContributions> | undefined;
  function Harness() { form = useFormContributions(); return null; }
  renderToStaticMarkup(<Harness />);
  if (!form) throw new Error("Form fixture did not render");
  return form;
}

describe("form-local contributions", () => {
  it("keeps submitted callbacks after the editor unmounts or changes", async () => {
    const form = controller();
    const afterSave = vi.fn();
    const unregister = form.register("owner", { afterSave });
    const submitted = form.snapshot();
    unregister();
    const nextAfterSave = vi.fn();
    form.register("owner", { afterSave: nextAfterSave });
    await submitted.afterSave("saved-record");
    expect(afterSave).toHaveBeenCalledWith("saved-record");
    expect(nextAfterSave).not.toHaveBeenCalled();
  });
  it("preserves ordinary preparation and validation for existing hosts", () => {
    const form = controller();
    const unregister = form.register("owner", {
      prepareData: data => ({ ...data, extension: "value" }),
    });
    expect(form.prepareData({ retained: true })).toEqual({ retained: true, extension: "value" });
    unregister();
    form.register("owner", { validate: () => "Invalid selection" });
    expect(() => form.prepareData({})).toThrow("Invalid selection");
  });
});
