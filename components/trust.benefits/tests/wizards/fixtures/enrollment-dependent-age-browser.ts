import { expect, vi } from "vitest";
import { storage } from "../../../../../server/storage";
import { todayYmd } from "../../../server/plugins/wizards/enrollment/foundation";
import type { createEnrollmentDispatchFixture } from "./enrollment-dispatch";
import type { EnrollmentBrowserContext } from "./enrollment-browser";

/** Exercise the shared dependent form against each caller-supplied enrollment. */
export async function verifyEnrollmentDependentAge(
  { page, base, sel, disabled }: EnrollmentBrowserContext,
  { state, seed, post }: ReturnType<typeof createEnrollmentDispatchFixture>,
  plugins: readonly { id: string }[],
) {
  const setInput = async (id: string, value: string) => {
    await page.$eval(sel(id), (node, text) => {
      const input = node as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  };
  const choose = async (label: string) => {
    await page.click(sel("select-relation-type"));
    await page.waitForSelector('[role="option"]');
    for (const option of await page.$$('[role="option"]')) {
      if (await option.evaluate(node => node.textContent) === label) {
        await option.click();
        return;
      }
    }
    throw new Error(`Relationship not offered: ${label}`);
  };
  const [year, monthDay] = [Number(todayYmd().slice(0, 4)), todayYmd().slice(5)];
  const under25 = `${year - 24}-${monthDay}`;
  const age25 = `${year - 25}-${monthDay}`;
  const age26 = `${year - 26}-${monthDay}`;
  const addButton = sel("button-add-dependent");
  for (const plugin of plugins) {
    state.matched = false;
    seed(plugin, "dependents", { eventType: "birth", eventAction: "add" });
    await page.goto(`${base}/wizards/enrollment-fixture`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(sel("input-dependent-dob"));
    await setInput("input-dependent-ssn", "123-45-6789");
    await setInput("input-dependent-dob", under25);
    await page.waitForFunction(() => !(document.querySelector('[data-testid="button-lookup-dependent"]') as HTMLButtonElement).disabled);
    await page.click(sel("button-lookup-dependent"));
    await page.waitForSelector(sel("input-dependent-given"));
    await setInput("input-dependent-given", "Fictional");
    await setInput("input-dependent-family", "Dependent");
    await choose("Parent");
    expect(await page.$(sel("alert-dependent-age-warning"))).toBeNull();
    expect(await disabled(addButton)).toBe(true);
    await page.$eval(sel("input-dependent-document"), node => {
      const files = new DataTransfer();
      files.items.add(new File(["%PDF-1.4\nfictional evidence"], "birth.pdf", { type: "application/pdf" }));
      (node as HTMLInputElement).files = files.files;
      node.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForSelector(sel("text-pending-document"));
    await page.waitForFunction(() => !(document.querySelector('[data-testid="button-add-dependent"]') as HTMLButtonElement).disabled);
    await setInput("input-dependent-dob", age25);
    await page.waitForSelector(sel("alert-dependent-age-warning"));
    expect(await disabled(addButton)).toBe(true);
    await page.click(sel("button-lookup-dependent"));
    await page.waitForFunction(() => !(document.querySelector('[data-testid="button-add-dependent"]') as HTMLButtonElement).disabled);
    expect(await page.$eval(sel("alert-dependent-age-warning"), node => node.textContent)).toContain(String(year + 1));
    await setInput("input-dependent-dob", age26);
    await page.waitForSelector(sel("alert-dependent-age-error"));
    expect(await disabled(addButton)).toBe(true);
    expect(await page.$eval(sel("input-dependent-given"), node => (node as HTMLInputElement).value)).toBe("Fictional");
    expect(await page.$eval(sel("select-relation-type"), node => node.textContent)).toContain("Parent");
    await page.click(sel("select-relation-type"));
    await page.waitForSelector('[role="option"]');
    expect(await page.$$eval('[role="option"]', nodes =>
      nodes.filter(node => node.getAttribute("aria-disabled") === "true").length)).toBe(5);
    await page.keyboard.press("Escape");
    for (const matched of [false, true]) {
      state.matched = matched;
      state.dependentDob = age26;
      for (const relationTypeId of ["configured-0", "forged-spouse"]) {
        state.events = [];
        const writesBefore = [storage.workers.createWorker, storage.workers.updateWorkerContactGender,
          storage.workers.updateWorkerContactBirthDate, storage.workerRelations.create]
          .map(fn => vi.mocked(fn).mock.calls.length);
        const refused = await post("dependents/submit", { action: "add", ssn: "123-45-6789",
          birthDate: age26, given: "Fictional", family: "Dependent", relationTypeId,
          relationshipName: "Spouse", documentFileId: "signature-file", gender: "gender-nota" });
        expect(refused.status).toBe(500);
        expect(state.events).toEqual([]);
        expect([storage.workers.createWorker, storage.workers.updateWorkerContactGender,
          storage.workers.updateWorkerContactBirthDate, storage.workerRelations.create]
          .map(fn => vi.mocked(fn).mock.calls.length)).toEqual(writesBefore);
        expect(state.rows.get("enrollment-fixture").data.dependents ?? []).toEqual([]);
      }
    }
    state.matched = true;
    await choose("Spouse");
    await page.waitForSelector(sel("alert-dependent-age-error"), { hidden: true });
    await page.click(sel("button-lookup-dependent"));
    await page.waitForFunction(() => !(document.querySelector('[data-testid="button-add-dependent"]') as HTMLButtonElement).disabled);
    await page.click(addButton);
    await page.waitForSelector(sel("row-dependent-dependent-relation"));
    expect(state.rows.get("enrollment-fixture").data.dependents[0]).toMatchObject({
      matchedExisting: true, birthDate: age26, relationTypeId: "configured-9",
    });
    await page.click(sel("button-remove-dependent-dependent-relation"));
    await page.waitForSelector(sel("row-dependent-dependent-relation"), { hidden: true });
    expect(state.rows.get("enrollment-fixture").data.dependents).toEqual([]);
    state.matched = false;
    await setInput("input-dependent-ssn", "123-45-6789");
    await setInput("input-dependent-dob", age25);
    await page.click(sel("button-lookup-dependent"));
    await page.waitForSelector(sel("input-dependent-given"));
    await setInput("input-dependent-given", "Fictional");
    await setInput("input-dependent-family", "Child");
    await choose("Parent of Handicapped Child");
    await page.$eval(sel("input-dependent-document"), node => {
      const files = new DataTransfer();
      files.items.add(new File(["%PDF-1.4\nfictional evidence"], "birth.pdf", { type: "application/pdf" }));
      (node as HTMLInputElement).files = files.files;
      node.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForFunction(() => !(document.querySelector('[data-testid="button-add-dependent"]') as HTMLButtonElement).disabled);
    await page.click(addButton);
    await page.waitForSelector(sel("row-dependent-dependent-relation"));
    expect(state.rows.get("enrollment-fixture").data.dependents[0]).toMatchObject({
      matchedExisting: false, birthDate: age25, relationTypeId: "configured-2",
    });
  }
}
