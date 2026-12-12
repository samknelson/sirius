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

/** Reuse the same ON/OFF/disabled/restored assertions for caller-owned screens. */
export async function verifyMaskScenarios({ page, fixture, scenarios }) {
  for (const [route, verify] of scenarios) {
    await page.goto(`${fixture.origin}${route}`, { waitUntil: "networkidle0" });
    await verify(true);
    await toggle(page);
    await verify(false);
    await toggle(page);
    await verify(true);
    fixture.controls.enabled = false;
    const prior = fixture.rows.get("presenter").maskMode;
    fixture.rows.get("presenter").maskMode = { version: 1, mode: "off", revision: prior.revision + 1 };
    await page.evaluate(() => { const c = new BroadcastChannel("sirius-screen-mask"); c.postMessage("changed"); c.close(); });
    await page.waitForSelector('[data-testid="button-mask-mode"]', { hidden: true });
    await verify(false);
    fixture.controls.enabled = true;
    await page.evaluate(() => { const c = new BroadcastChannel("sirius-screen-mask"); c.postMessage("changed"); c.close(); });
    await page.waitForSelector('[data-testid="button-mask-mode"]');
    await toggle(page);
    await verify(true);
    console.log(`PASS screen ON, OFF, disabled and restoration: ${route}`);
  }
}
