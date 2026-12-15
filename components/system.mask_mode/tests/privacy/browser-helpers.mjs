export async function until(page, selector, expected) {
  await page.waitForFunction((selector, expected) => document.querySelector(selector)?.textContent === expected,
    { timeout: 15000 }, selector, expected);
}

export async function untilAttribute(page, selector, name, expected) {
  await page.waitForFunction((selector, name, expected) => document.querySelector(selector)?.getAttribute(name) === expected,
    { timeout: 15000 }, selector, name, expected);
}

export async function toggle(page) {
  await page.bringToFront();
  await page.waitForFunction(() => getComputedStyle(document.body).pointerEvents !== "none" &&
    !document.querySelector('[role="dialog"]') &&
    !document.querySelector('[data-testid="button-mask-mode"]')?.disabled);
  const wasOn = (await page.$eval('[data-testid="button-mask-mode"]', el => el.getAttribute("aria-pressed"))) === "true";
  page.once("dialog", dialog => dialog.accept());
  await page.click('[data-testid="button-mask-mode"]');
  await untilAttribute(page, '[data-testid="button-mask-mode"]', "aria-label", wasOn ? "Mask Mode OFF" : "Mask Mode ON — screen only");
}
